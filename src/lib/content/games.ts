import { randomUUID } from "node:crypto";
import { and, asc, eq, ne } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, media, type Game } from "@/db/schema";
import { latestAudit } from "@/lib/github-audit/store";
import { parseReasons } from "@/lib/github-audit/schemas";
import { assertRoom, LAST, moveInLevel, readShelf, renumber } from "./arrange";
import { GithubLinkRefusedError, NotFoundError, SlugTakenError, isUniqueViolation } from "./errors";
import type { GameInput } from "./validation";

export type GameWithCover = Game & { coverKey: string | null; coverAlt: string | null };

const withCover = (db: Db) =>
  db
    .select({ game: games, coverKey: media.storageKey, coverAlt: media.alt })
    .from(games)
    .leftJoin(media, eq(games.coverMediaId, media.id));

const flat = (r: { game: Game; coverKey: string | null; coverAlt: string | null }): GameWithCover => ({
  ...r.game,
  coverKey: r.coverKey,
  coverAlt: r.coverAlt,
});

/** Jeux publiés, triés par sort_order. */
export async function listPublishedGames(db: Db): Promise<GameWithCover[]> {
  const rows = await withCover(db).where(eq(games.published, true)).orderBy(asc(games.sortOrder), asc(games.name));
  return rows.map(flat);
}

export async function getPublishedGame(db: Db, slug: string): Promise<GameWithCover | null> {
  const [row] = await withCover(db).where(and(eq(games.slug, slug), eq(games.published, true))).limit(1);
  return row ? flat(row) : null;
}

/** Tous les jeux (admin). */
export async function listAllGames(db: Db): Promise<Game[]> {
  return db.select().from(games).orderBy(asc(games.sortOrder), asc(games.name));
}

export async function getGameById(db: Db, id: string): Promise<Game | null> {
  const [row] = await db.select().from(games).where(eq(games.id, id)).limit(1);
  return row ?? null;
}

async function slugTaken(db: Db, slug: string, exceptId: string | null): Promise<boolean> {
  const where = exceptId ? and(eq(games.slug, slug), ne(games.id, exceptId)) : eq(games.slug, slug);
  const [row] = await db.select({ id: games.id }).from(games).where(where).limit(1);
  return Boolean(row);
}

/** Crée (sans id) ou met à jour (avec id) un jeu. Renvoie le jeu et l'ancien slug éventuel. */
export async function saveGame(
  db: Db,
  input: GameInput,
  now = new Date(),
): Promise<{ game: Game; previousSlug: string | null }> {
  if (await slugTaken(db, input.slug, input.id)) throw new SlugTakenError();
  // Le lien public n'est jamais activé sans un audit accepté du repo saisi (rien n'est enregistré sinon).
  if (input.githubLinkPublic) {
    const audit = input.githubRepo ? await latestAudit(db, input.githubRepo) : null;
    if (!audit) throw new GithubLinkRefusedError([]);
    if (audit.verdict !== "accepte") throw new GithubLinkRefusedError(parseReasons(audit.reasons));
  }
  const values = {
    slug: input.slug,
    name: input.name,
    pitch: input.pitch,
    description: input.description,
    status: input.status,
    genre: input.genre,
    accentColor: input.accentColor,
    externalUrl: input.externalUrl,
    githubRepo: input.githubRepo,
    githubLinkPublic: input.githubLinkPublic,
    coverMediaId: input.coverMediaId,
    placeholder: input.placeholder,
    published: input.published,
    folderId: input.folderId,
    updatedAt: now,
  };
  try {
    return await db.transaction(async (tx) => {
      const shelf = await readShelf(tx);
      const previous = input.id ? shelf.games.find((g) => g.id === input.id) : undefined;
      if (input.id && !previous) throw new NotFoundError("Jeu");
      if (input.folderId && !shelf.folders.some((f) => f.id === input.folderId)) throw new NotFoundError("Dossier");
      const moved = !previous || previous.folderId !== input.folderId;
      const next: Game = { ...values, id: previous?.id ?? randomUUID(), sortOrder: moved ? LAST : previous.sortOrder };
      const others = previous ? shelf.games.filter((g) => g.id !== previous.id) : shelf.games;
      assertRoom(shelf, { folders: shelf.folders, games: [...others, next] });
      await tx.insert(games).values(next).onConflictDoUpdate({ target: games.id, set: next });
      if (moved) await renumber(tx);
      const [game] = await tx.select().from(games).where(eq(games.id, next.id));
      return { game: game!, previousSlug: previous?.slug ?? null };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new SlugTakenError();
    throw e;
  }
}

export async function setGamePublished(db: Db, id: string, published: boolean, now = new Date()): Promise<Game> {
  return db.transaction(async (tx) => {
    const shelf = await readShelf(tx);
    assertRoom(shelf, { folders: shelf.folders, games: shelf.games.map((g) => (g.id === id ? { ...g, published } : g)) });
    const [game] = await tx.update(games).set({ published, updatedAt: now }).where(eq(games.id, id)).returning();
    if (!game) throw new NotFoundError("Jeu");
    return game;
  });
}

/** Échange le jeu avec son voisin dans son niveau (jeu ou dossier). */
export async function moveGame(db: Db, id: string, direction: "up" | "down"): Promise<void> {
  await db.transaction((tx) => moveInLevel(tx, "game", id, direction));
}

export async function deleteGame(db: Db, id: string): Promise<Game> {
  const [game] = await db.delete(games).where(eq(games.id, id)).returning();
  if (!game) throw new NotFoundError("Jeu");
  return game;
}
