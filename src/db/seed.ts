import { randomUUID } from "node:crypto";
import type { Db } from "./client";
import { games, pages } from "./schema";
import { GAMES } from "@/content/games";
import { SEED_PAGES } from "@/content/seed-pages";

/**
 * Insère les jeux et pages initiaux. Idempotent : une ligne dont le slug existe déjà n'est jamais
 * modifiée (les éditions faites depuis l'admin sont conservées).
 */
export async function seedContent(db: Db, now = new Date()): Promise<{ games: number; pages: number }> {
  let g = 0;
  for (const [i, game] of GAMES.entries()) {
    const res = await db
      .insert(games)
      .values({
        id: randomUUID(),
        slug: game.slug,
        name: game.nom,
        pitch: game.pitch,
        description: game.placeholder ? "" : game.pitch,
        status: game.statut,
        genre: game.genre,
        accentColor: game.couleur,
        externalUrl: game.lien ?? null,
        placeholder: Boolean(game.placeholder),
        published: true,
        sortOrder: i,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: games.slug })
      .returning({ id: games.id });
    g += res.length;
  }
  let p = 0;
  for (const page of SEED_PAGES) {
    const res = await db
      .insert(pages)
      .values({ id: randomUUID(), ...page, published: true, updatedAt: now })
      .onConflictDoNothing({ target: pages.slug })
      .returning({ id: pages.id });
    p += res.length;
  }
  return { games: g, pages: p };
}
