import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { gameFolders, games, type GameFolder } from "@/db/schema";
import { assertRoom, LAST, moveInLevel, readShelf, renumber, type Shelf } from "./arrange";
import { FolderNotEmptyError, FolderParentError, NotFoundError } from "./errors";
import { listPublishedGames, type GameWithCover } from "./games";
import { buildTree, type LevelItem } from "./tree";
import type { FolderInput } from "./validation";

/** Tous les dossiers, vides compris. */
export async function listFolders(db: Db): Promise<GameFolder[]> {
  return db.select().from(gameFolders).orderBy(asc(gameFolders.sortOrder), asc(gameFolders.name));
}

/** Dossiers avec leur chemin (« Action / Arène »), dans l'ordre de l'arbre, pour les listes de l'admin. */
export function folderPaths(folders: readonly GameFolder[]): { id: string; label: string }[] {
  const walk = (items: LevelItem<never>[], prefix: string): { id: string; label: string }[] =>
    items.flatMap((i) => (i.kind === "folder" ? [{ id: i.id, label: prefix + i.name }, ...walk(i.items, `${prefix}${i.name} / `)] : []));
  return walk(buildTree<never>(folders, [], { keepEmpty: true }), "");
}

/** Jeux publiés, rangés en dossiers. */
export async function publicGameTree(db: Db): Promise<LevelItem<GameWithCover>[]> {
  const [folders, games] = await Promise.all([listFolders(db), listPublishedGames(db)]);
  return buildTree(folders, games);
}

/** Adresse d'un dossier, calculée une fois depuis son nom : les liens déjà partagés survivent à un renommage. */
function freeSlug(name: string, folders: readonly GameFolder[]): string {
  const base =
    name
      .toLowerCase()
      .replaceAll("œ", "oe")
      .replaceAll("æ", "ae")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "dossier";
  const taken = new Set(folders.map((f) => f.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/** `true` si `id` est `ancestorId` ou l'un de ses descendants. */
export function isWithin(folders: readonly { id: string; parentId: string | null }[], id: string, ancestorId: string): boolean {
  const seen = new Set<string>();
  for (let at: string | null = id; at && !seen.has(at); at = folders.find((f) => f.id === at)?.parentId ?? null) {
    if (at === ancestorId) return true;
    seen.add(at);
  }
  return false;
}

/** Crée (sans id) ou modifie un dossier. `gameId`, à la création seulement, y range aussi un jeu. */
export async function saveFolder(db: Db, input: FolderInput, now = new Date()): Promise<GameFolder> {
  return db.transaction(async (tx) => {
    const shelf = await readShelf(tx);
    const previous = input.id ? shelf.folders.find((f) => f.id === input.id) : undefined;
    if (input.id && !previous) throw new NotFoundError("Dossier");
    if (input.parentId) {
      if (!shelf.folders.some((f) => f.id === input.parentId)) throw new NotFoundError("Dossier");
      if (previous && isWithin(shelf.folders, input.parentId, previous.id)) throw new FolderParentError();
    }
    const moved = !previous || previous.parentId !== input.parentId;
    const folder: GameFolder = {
      id: previous?.id ?? randomUUID(),
      slug: previous?.slug ?? freeSlug(input.name, shelf.folders),
      name: input.name,
      parentId: input.parentId,
      sortOrder: moved ? LAST : previous.sortOrder,
      updatedAt: now,
    };
    const game = !previous && input.gameId ? shelf.games.find((g) => g.id === input.gameId) : undefined;
    if (!previous && input.gameId && !game) throw new NotFoundError("Jeu");
    const after: Shelf = {
      folders: previous ? shelf.folders.map((f) => (f.id === folder.id ? folder : f)) : [...shelf.folders, folder],
      games: game ? shelf.games.map((g) => (g.id === game.id ? { ...g, folderId: folder.id, sortOrder: LAST } : g)) : shelf.games,
    };
    assertRoom(shelf, after);
    await tx.insert(gameFolders).values(folder).onConflictDoUpdate({ target: gameFolders.id, set: folder });
    if (game) await tx.update(games).set({ folderId: folder.id, sortOrder: LAST, updatedAt: now }).where(eq(games.id, game.id));
    if (moved) await renumber(tx);
    const [saved] = await tx.select().from(gameFolders).where(eq(gameFolders.id, folder.id));
    return saved!;
  });
}

/** Seul un dossier vide se supprime : rien ne remonte à l'accueil sans qu'on l'ait demandé. */
export async function deleteFolder(db: Db, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const shelf = await readShelf(tx);
    if (!shelf.folders.some((f) => f.id === id)) throw new NotFoundError("Dossier");
    if (shelf.folders.some((f) => f.parentId === id) || shelf.games.some((g) => g.folderId === id)) throw new FolderNotEmptyError();
    await tx.delete(gameFolders).where(eq(gameFolders.id, id));
  });
}

export async function moveFolder(db: Db, id: string, direction: "up" | "down"): Promise<void> {
  await db.transaction((tx) => moveInLevel(tx, "folder", id, direction));
}
