import { randomUUID } from "node:crypto";
import type { Db } from "./client";
import { and, eq, inArray } from "drizzle-orm";
import { games, pages, pressSettings } from "./schema";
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
      .values({ id: randomUUID(), slug: page.slug, title: page.title, body: page.body, published: true, updatedAt: now })
      .onConflictDoNothing({ target: pages.slug })
      .returning({ id: pages.id });
    p += res.length;
    // Page déjà présente et encore identique à un ancien texte du seed (jamais éditée) : mise à jour. Sinon, intacte.
    if (res.length === 0 && page.previousBodies?.length) {
      const upd = await db
        .update(pages)
        .set({ title: page.title, body: page.body, updatedAt: now })
        .where(and(eq(pages.slug, page.slug), inArray(pages.body, page.previousBodies)))
        .returning({ id: pages.id });
      p += upd.length;
    }
  }
  // Espace presse : contact « À compléter » ; la présentation reste vide (reprise du texte de la page « studio »).
  await db
    .insert(pressSettings)
    .values({ id: "main", studioText: "", contact: "À compléter", updatedAt: now })
    .onConflictDoNothing({ target: pressSettings.id });
  return { games: g, pages: p };
}
