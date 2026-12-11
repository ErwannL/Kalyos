import type { Db } from "@/db/client";
import { games } from "@/db/schema";
import { fold } from "../spec";

export interface GameRef {
  id: string;
  slug: string;
  name: string;
  published: boolean;
}

/** Jeu désigné par son nom ou son slug, sans casse ni accents (« ascendrya », « Riftline »). `null` si aucun ou plusieurs. */
export async function findGame(db: Db, query: string): Promise<{ game: GameRef | null; candidates: string[] }> {
  const all = await db.select({ id: games.id, slug: games.slug, name: games.name, published: games.published }).from(games);
  const q = fold(query.trim());
  const exact = all.filter((g) => fold(g.slug) === q || fold(g.name) === q);
  if (exact.length === 1) return { game: exact[0]!, candidates: [] };
  const partial = all.filter((g) => fold(g.name).includes(q) || fold(g.slug).includes(q));
  if (partial.length === 1) return { game: partial[0]!, candidates: [] };
  return { game: null, candidates: (partial.length ? partial : all).map((g) => g.name).slice(0, 10) };
}

/** Résultat « jeu introuvable » commun aux outils : le modèle doit le dire, pas deviner. */
export const gameNotFound = (query: string, candidates: string[]) => ({
  data: { found: false, game: query, knownGames: candidates, note: "Jeu introuvable ou ambigu : demande de préciser parmi knownGames." },
});
