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
import { listPublishedGames, type GameWithCover } from "@/lib/content/games";
import { canShowRepoLink, repoUrl } from "@/lib/github-audit/link";
import { latestAudit } from "@/lib/github-audit/store";
import { isValidRepo } from "@/lib/github/repo";
import type { Source } from "../../core/protocol";
import { publicGameUrl } from "../../knowledge/documents";
import { foldText, markdownToPlain, truncateNotes } from "../../knowledge/text";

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

export function gameSource(game: Pick<PublishedGame, "name" | "externalUrl" | "updatedAt">): Source {
  return { kind: "game", title: game.name, url: publicGameUrl(game.externalUrl), updatedAt: game.updatedAt.toISOString() };
}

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

export function releaseSource(game: Pick<PublishedGame, "name" | "externalUrl">, r: PublicRelease): Source {
  return { kind: "release", title: `${game.name} ${r.tag}`, url: publicGameUrl(game.externalUrl), ref: r.tag, updatedAt: r.publishedAt.toISOString() };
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
