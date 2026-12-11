/**
 * État réel du studio au moment où la personne arrive (chapitre 3) : la visite et le « Quoi de neuf » sont générés à partir
 * de ces données, jamais d'un texte figé. Lecture seule, quelques requêtes simples (une poignée de jeux).
 */
import { and, asc, count, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  achievements,
  cloudSaves,
  games,
  leaderboards,
  media,
  pages,
  releases,
  type GameStatus,
} from "@/db/schema";
import { externalGameUrl } from "@/lib/content/game-links";
import { siteFeatures } from "./features";

/** Nombre de releases récentes gardées par jeu (« Quoi de neuf » : au-delà, « et N autres »). */
export const RECENT_RELEASES = 5;

export type ReleaseState = {
  id: string;
  tag: string;
  name: string;
  htmlUrl: string;
  publishedAt: number;
  prerelease: boolean;
};

export type GameState = {
  id: string;
  slug: string;
  name: string;
  pitch: string;
  genre: string;
  status: GameStatus;
  /** Jeu provisoire (« Projet 2 ») : rien de montrable. */
  placeholder: boolean;
  /** Site du projet, s'il est utilisable comme lien. */
  externalUrl: string | null;
  /** Releases les plus récentes d'abord (au plus RECENT_RELEASES). */
  releases: ReleaseState[];
  achievements: number;
  leaderboards: number;
  /** Au moins une sauvegarde cloud existe pour ce jeu (la fonctionnalité est branchée). */
  cloudSaves: boolean;
};

export type StudioState = {
  /** Jeux publiés, dans l'ordre de la vitrine. */
  games: GameState[];
  /** Premier paragraphe de la page « studio » (texte saisi dans l'admin, en français), ou vide. */
  studioText: string;
  /** Fonctionnalités du site présentes dans ce déploiement (voir features.ts). */
  features: string[];
};

const countBy = async (db: Db, table: typeof achievements | typeof leaderboards | typeof cloudSaves, ids: string[]) => {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ gameId: table.gameId, n: count() })
    .from(table)
    .where(inArray(table.gameId, ids))
    .groupBy(table.gameId);
  return new Map(rows.map((r) => [r.gameId, r.n]));
};

export async function loadStudioState(db: Db): Promise<StudioState> {
  const rows = await db.select().from(games).where(eq(games.published, true)).orderBy(asc(games.sortOrder), asc(games.name));
  const ids = rows.map((g) => g.id);
  const [ach, lbs, saves] = await Promise.all([countBy(db, achievements, ids), countBy(db, leaderboards, ids), countBy(db, cloudSaves, ids)]);
  const recent = new Map<string, ReleaseState[]>();
  for (const id of ids) {
    const rel = await db
      .select()
      .from(releases)
      .where(eq(releases.gameId, id))
      .orderBy(desc(releases.publishedAt))
      .limit(RECENT_RELEASES);
    recent.set(
      id,
      rel.map((r) => ({
        id: r.id,
        tag: r.tag,
        name: r.name,
        htmlUrl: r.htmlUrl,
        publishedAt: r.publishedAt.getTime(),
        prerelease: r.prerelease,
      })),
    );
  }
  const [studio] = await db
    .select({ body: pages.body })
    .from(pages)
    .where(and(eq(pages.slug, "studio"), eq(pages.published, true)))
    .limit(1);
  return {
    games: rows.map((g) => ({
      id: g.id,
      slug: g.slug,
      name: g.name,
      pitch: g.pitch,
      genre: g.genre,
      status: g.status,
      placeholder: g.placeholder,
      externalUrl: externalGameUrl(g.externalUrl),
      releases: recent.get(g.id) ?? [],
      achievements: ach.get(g.id) ?? 0,
      leaderboards: lbs.get(g.id) ?? 0,
      cloudSaves: (saves.get(g.id) ?? 0) > 0,
    })),
    studioText: plainParagraph(studio?.body ?? ""),
    features: siteFeatures().map((f) => f.id),
  };
}

/** Premier paragraphe d'un Markdown, en texte brut sur une ligne (titres, liens et emphases retirés). */
export function plainParagraph(markdown: string): string {
  const first =
    markdown
      .trim()
      .split(/\n\s*\n/)
      .find((p) => p.trim() && !/^\s*#/.test(p)) ?? "";
  return first
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Chiffres de l'admin (tous les jeux, publiés ou non). */
export type AdminState = {
  games: number;
  published: number;
  byStatus: Record<GameStatus, number>;
  releases: number;
  latestRelease: { game: string; tag: string; publishedAt: number } | null;
  media: number;
  linkedRepos: number;
  /** Premier jeu (ordre de l'admin), pour montrer le formulaire et son champ GitHub. */
  firstGameId: string | null;
};

export async function loadAdminState(db: Db): Promise<AdminState> {
  const all = await db
    .select({ id: games.id, status: games.status, published: games.published, githubRepo: games.githubRepo })
    .from(games)
    .orderBy(asc(games.sortOrder), asc(games.name));
  const byStatus: Record<GameStatus, number> = { sorti: 0, "en-cours": 0, "en-projet": 0 };
  for (const g of all) byStatus[g.status] += 1;
  const [rel] = await db.select({ n: count() }).from(releases);
  const [latest] = await db
    .select({ game: games.name, tag: releases.tag, publishedAt: releases.publishedAt })
    .from(releases)
    .innerJoin(games, eq(games.id, releases.gameId))
    .orderBy(desc(releases.publishedAt))
    .limit(1);
  const [med] = await db.select({ n: count() }).from(media);
  const [linked] = await db.select({ n: count() }).from(games).where(isNotNull(games.githubRepo));
  return {
    games: all.length,
    published: all.filter((g) => g.published).length,
    byStatus,
    releases: rel?.n ?? 0,
    latestRelease: latest ? { game: latest.game, tag: latest.tag, publishedAt: latest.publishedAt.getTime() } : null,
    media: med?.n ?? 0,
    linkedRepos: linked?.n ?? 0,
    firstGameId: all[0]?.id ?? null,
  };
}
