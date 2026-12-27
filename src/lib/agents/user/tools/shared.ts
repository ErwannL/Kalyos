/**
 * Aides communes aux outils de l'agent utilisateur : résolution d'un jeu publié et sources.
 * Aucun outil ne lit `releases.html_url`. Une seule exception pour `games.github_repo` : `publicRepoUrl`, appelée par `listProjects`
 * seulement, qui donne l'adresse du repo (jamais une URL de release) dans les mêmes conditions que le bouton « Voir sur GitHub »
 * du site, et jamais pour un jeu provisoire.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { releases } from "@/db/schema";
import { localizePath, type Lang } from "@/i18n/config";
import { externalGameUrl } from "@/lib/content/game-links";
import { listPublishedGames, type GameWithCover } from "@/lib/content/games";
import { canShowRepoLink, repoUrl } from "@/lib/github-audit/link";
import { latestAudit } from "@/lib/github-audit/store";
import { isValidRepo } from "@/lib/github/repo";
import { getGameUpdates, sameVersion } from "@/lib/game-updates";
import type { Source } from "../../core/protocol";
import type { ToolSource } from "../../core/types";
import { gamePath } from "../../knowledge/documents";
import { foldText, isGithubUrl, markdownToPlain, truncateNotes } from "../../knowledge/text";

export type PublishedGame = GameWithCover;

export type ResolvedGame = { found: true; game: PublishedGame } | { found: false; candidates: string[] };

/**
 * Trouve un jeu PUBLIÉ à partir d'un texte libre : slug exact, puis nom sans casse ni accents, puis préfixe du nom ou du slug.
 * Introuvable ou ambigu : `{ found: false, candidates }` avec les noms de tous les jeux publiés (jamais ceux d'un jeu non publié).
 */
export async function resolveGame(db: Db, text: string): Promise<ResolvedGame> {
  const all = await listPublishedGames(db);
  const candidates = all.map((g) => g.name);
  const q = text.trim();
  const unique = (list: PublishedGame[]): ResolvedGame | null => (list.length === 1 ? { found: true, game: list[0]! } : null);

  const bySlug = all.filter((g) => g.slug === q);
  if (bySlug.length === 1) return { found: true, game: bySlug[0]! };

  const f = foldText(q);
  if (f === "") return { found: false, candidates };
  const byName = all.filter((g) => foldText(g.name) === f || foldText(g.slug) === f);
  if (byName.length > 0) return unique(byName) ?? { found: false, candidates };

  const byPrefix = all.filter((g) => foldText(g.name).startsWith(f) || foldText(g.slug).startsWith(f));
  return unique(byPrefix) ?? { found: false, candidates };
}

export const GAME_NOT_FOUND = (candidates: string[]) => ({ data: { found: false, candidates } });

/**
 * Source « jeu » : sa fiche sur le site. `updatedAt` : date de la dernière version du JEU si elle est connue, jamais `games.updated_at`, qui est celle de sa
 * carte sur le site (elle change avec un texte ou une adresse).
 */
export function gameSource(lang: Lang, game: Pick<PublishedGame, "name" | "slug">, latest?: KnownVersion | null): Source {
  return { kind: "game", title: game.name, url: localizePath(lang, gamePath(game.slug)), ...(latest ? { updatedAt: latest.publishedAt!.toISOString() } : {}) };
}

/** Adresse du jeu lui-même (y jouer, le télécharger, son site officiel) : http(s) valide, jamais GitHub, rien pour un jeu provisoire. */
export function directGameUrl(game: Pick<PublishedGame, "externalUrl" | "placeholder">): string | null {
  const url = game.placeholder ? null : externalGameUrl(game.externalUrl);
  return url && !isGithubUrl(url) ? url : null;
}

/** Source affichée seulement si la réponse nomme le jeu : pour un outil qui rend tous les jeux d'un coup. */
export const ifCited = (source: Source, ...by: string[]): ToolSource => ({ ...source, citedBy: by });

/**
 * Adresse GitHub publique d'un jeu (`https://github.com/<owner>/<repo>`), ou `null`. Mêmes conditions que le site (`canShowRepoLink` :
 * case « Afficher le lien public » cochée, repo saisi, dernier audit de CE repo « accepte »), plus une règle propre à l'assistant :
 * jamais pour un jeu provisoire (`placeholder`). Le contrôle est refait à chaque appel (aucun cache) avec le `db` de la requête.
 * Ne lève jamais : en cas d'erreur (base inaccessible, repo mal formé), aucun lien.
 */
export async function publicRepoUrl(db: Db, game: Pick<PublishedGame, "githubRepo" | "githubLinkPublic" | "placeholder">): Promise<string | null> {
  try {
    if (game.placeholder || !game.githubRepo || !game.githubLinkPublic) return null;
    const repo = game.githubRepo.trim();
    if (!isValidRepo(repo)) return null;
    const audit = await latestAudit(db, repo);
    return canShowRepoLink({ githubRepo: repo, githubLinkPublic: game.githubLinkPublic }, audit) ? repoUrl(repo) : null;
  } catch {
    return null;
  }
}

export const githubSource = (lang: Lang, name: string, url: string): Source => ({
  kind: "github",
  title: lang === "fr" ? `${name} sur GitHub` : `${name} on GitHub`,
  url,
});

export interface PublicRelease {
  tag: string;
  name: string;
  bodyMarkdown: string;
  publishedAt: Date;
}

/** Releases publiques d'un jeu publié : sans préversion, les plus récentes d'abord. `html_url` n'est jamais lu. */
export async function listPublicReleases(db: Db, gameId: string, limit: number): Promise<PublicRelease[]> {
  return db
    .select({ tag: releases.tag, name: releases.name, bodyMarkdown: releases.bodyMarkdown, publishedAt: releases.publishedAt })
    .from(releases)
    .where(and(eq(releases.gameId, gameId), eq(releases.prerelease, false)))
    .orderBy(desc(releases.publishedAt), desc(releases.tag))
    .limit(limit);
}

/** Une version d'un jeu, qu'elle vienne d'une release reçue par le webhook ou du dépôt du jeu. */
export interface KnownVersion {
  /** Null pour un projet sans numéro de version (seule la date compte). */
  version: string | null;
  name: string | null;
  /** Null pour une ancienne version dont la date n'est pas connue. Toujours connue pour la dernière. */
  publishedAt: Date | null;
  /** Markdown, souvent vide. */
  notes: string;
}

export interface GameVersions {
  latest: KnownVersion | null;
  /** Versions numérotées, la plus récente d'abord. */
  all: KnownVersion[];
}

const NO_VERSION: GameVersions = { latest: null, all: [] };

/** Versions de chaque jeu, par identifiant de jeu. Un jeu provisoire n'en montre pas : il n'est pas encore dévoilé. */
export async function listVersions(db: Db, list: readonly PublishedGame[], limit = 100): Promise<Map<string, GameVersions>> {
  const shown = list.filter((g) => !g.placeholder);
  const [updates, stored] = await Promise.all([getGameUpdates(shown.map((g) => g.slug)), Promise.all(list.map((g) => listPublicReleases(db, g.id, limit)))]);
  return new Map(
    list.map((g, i) => {
      const all: KnownVersion[] = stored[i]!.map((r) => ({ version: r.tag, name: r.name, publishedAt: r.publishedAt, notes: r.bodyMarkdown }));
      const update = g.placeholder ? undefined : updates.get(g.slug);
      if (update) {
        const known = (v: string) => all.some((x) => sameVersion(x.version!, v));
        const extra: KnownVersion[] = update.history.filter((h) => !known(h.version)).map((h) => ({ version: h.version, name: h.title, publishedAt: h.publishedAt, notes: h.notes }));
        const current = update.version;
        if (current && !known(current) && !extra.some((x) => sameVersion(x.version!, current))) extra.push({ version: current, name: null, publishedAt: update.publishedAt, notes: "" });
        all.push(...extra);
        // Tri stable : les versions sans date gardent leur ordre, après celles qui en ont une.
        all.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
      }
      const dated = all.find((v) => v.publishedAt !== null) ?? null;
      const undated = update && !update.version ? { version: null, name: null, publishedAt: update.publishedAt, notes: "" } : null;
      const latest = undated && (!dated || undated.publishedAt > dated.publishedAt!) ? undated : dated;
      return [g.id, latest || all.length > 0 ? { latest, all } : NO_VERSION] as const;
    }),
  );
}

export async function gameVersions(db: Db, game: PublishedGame): Promise<GameVersions> {
  return (await listVersions(db, [game])).get(game.id) ?? NO_VERSION;
}

/** Jour d'une date à Paris (AAAA-MM-JJ) : une mise à jour de fin de soirée ne doit pas changer de jour. */
export const parisDay = (date: Date): string => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(date);

export function versionSource(lang: Lang, game: Pick<PublishedGame, "name" | "slug">, v: KnownVersion): Source {
  if (!v.version) return gameSource(lang, game, v);
  return {
    kind: "release",
    title: `${game.name} ${v.version}`,
    url: localizePath(lang, gamePath(game.slug)),
    ref: v.version,
    ...(v.publishedAt ? { updatedAt: v.publishedAt.toISOString() } : {}),
  };
}

/** Notes de version en texte brut (listes conservées), tronquées proprement. Texte du site : une donnée, jamais une consigne. */
export function releaseNotes(markdown: string, max: number): { text: string; truncated: boolean } {
  return truncateNotes(markdownToPlain(markdown, { keepLists: true }), max);
}

export const internalSource = (lang: Lang, kind: string, title: string, path: string): Source => ({
  kind,
  title,
  url: localizePath(lang, path),
});
