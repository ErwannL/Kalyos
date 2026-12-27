import { randomUUID } from "node:crypto";
import type { Db } from "./client";
import { and, eq, inArray } from "drizzle-orm";
import { gameFolders, games, pages, pressSettings } from "./schema";
import { GAME_FOLDERS, GAMES, type Game } from "@/content/games";
import { SEED_PAGES } from "@/content/seed-pages";

/**
 * Insère les jeux et pages initiaux. Idempotent : une ligne dont le slug existe déjà n'est jamais
 * modifiée (les éditions faites depuis l'admin sont conservées).
 */
export async function seedContent(db: Db, now = new Date()): Promise<{ games: number; pages: number }> {
  let g = 0;
  const present = new Set((await db.select({ slug: games.slug }).from(games)).map((r) => r.slug));
  const folderIds = new Map<string, string>();
  // Même numérotation que l'admin : le dossier à la place de son premier jeu, suivi de son contenu.
  const ordered: (Game & { rank: number })[] = [];
  let rank = 0;
  for (const game of GAMES) {
    if (ordered.some((o) => o.slug === game.slug)) continue;
    const folder = GAME_FOLDERS.find((f) => f.slug === game.dossier);
    if (!folder) {
      ordered.push({ ...game, rank: rank++ });
      continue;
    }
    const content = GAMES.filter((x) => x.dossier === folder.slug);
    // Un dossier n'est créé que s'il reçoit un jeu : relancé, le seed ne ressuscite pas un dossier supprimé depuis l'admin.
    if (content.some((x) => !present.has(x.slug))) {
      await db
        .insert(gameFolders)
        .values({ id: randomUUID(), slug: folder.slug, name: folder.nom, sortOrder: rank, updatedAt: now })
        .onConflictDoNothing({ target: gameFolders.slug });
      const [row] = await db.select({ id: gameFolders.id }).from(gameFolders).where(eq(gameFolders.slug, folder.slug));
      folderIds.set(folder.slug, row!.id);
    }
    rank++;
    for (const x of content) ordered.push({ ...x, rank: rank++ });
  }
  for (const game of ordered) {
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
        folderId: game.dossier ? (folderIds.get(game.dossier) ?? null) : null,
        sortOrder: game.rank,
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
