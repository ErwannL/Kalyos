/**
 * « Tous les jeux » : les sections de la page (une par dossier de l'accueil, puis les jeux hors dossier) et leur filtrage.
 * Logique pure, utilisée côté client, testée dans game-filter.test.ts.
 */
import type { GameStatus } from "@/db/schema";
import type { PlayMode } from "@/content/game-facts";
import type { LevelItem } from "./tree";

/** Identifiant des jeux de l'accueil : « _ » est interdit dans un slug, aucun dossier ne peut le prendre. */
export const LOOSE_ID = "hors_dossier";

export type Section<G> = {
  /** Slug du dossier (ancre de la page), ou `LOOSE_ID`. */
  id: string;
  /** Null pour les jeux hors dossier. */
  name: string | null;
  games: G[];
  sub: Section<G>[];
};

export type Filters = { query: string; play: PlayMode | ""; status: GameStatus | ""; folder: string };
export const NO_FILTERS: Filters = { query: "", play: "", status: "", folder: "" };

export type FilterableGame = { name: string; genre: string; status: GameStatus; play: readonly PlayMode[] };

/** Les dossiers dans l'ordre de l'accueil, puis les jeux hors dossier. */
export function toSections<G>(tree: readonly LevelItem<G>[]): Section<G>[] {
  const level = (items: readonly LevelItem<G>[]) => ({
    games: items.flatMap((i) => (i.kind === "game" ? [i.game] : [])),
    sub: items.flatMap((i): Section<G>[] => (i.kind === "folder" ? [{ id: i.slug, name: i.name, ...level(i.items) }] : [])),
  });
  const { games, sub } = level(tree);
  return games.length > 0 ? [...sub, { id: LOOSE_ID, name: null, games, sub: [] }] : sub;
}

export function countGames<G>(sections: readonly Section<G>[]): number {
  return sections.reduce((n, s) => n + s.games.length + countGames(s.sub), 0);
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** `folder` désigne une section de premier niveau ; les sections vidées par les filtres disparaissent. */
export function filterSections<G extends FilterableGame>(sections: readonly Section<G>[], filters: Filters): Section<G>[] {
  const query = plain(filters.query.trim());
  const keep = (g: G) =>
    (!query || plain(`${g.name} ${g.genre}`).includes(query)) &&
    (!filters.play || g.play.includes(filters.play)) &&
    (!filters.status || g.status === filters.status);
  const prune = (list: readonly Section<G>[]): Section<G>[] =>
    list.map((s) => ({ ...s, games: s.games.filter(keep), sub: prune(s.sub) })).filter((s) => s.games.length > 0 || s.sub.length > 0);
  return prune(filters.folder ? sections.filter((s) => s.id === filters.folder) : sections);
}
