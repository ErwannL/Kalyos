/**
 * Aides communes aux outils de l'agent utilisateur : résolution d'un jeu publié et sources.
 * Aucun outil ne lit `releases.html_url` ni `games.github_repo` : ces colonnes ne sont jamais sélectionnées.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { releases } from "@/db/schema";
import { localizePath, type Lang } from "@/i18n/config";
import { listPublishedGames, type GameWithCover } from "@/lib/content/games";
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
