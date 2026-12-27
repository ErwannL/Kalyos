/**
 * Écritures qui touchent au rangement, communes aux jeux et aux dossiers : lecture de l'arborescence, limite par niveau et
 * numérotation. À appeler dans une transaction, pour que la limite soit vérifiée sur l'état réellement modifié.
 */
import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { gameFolders, games, type Game, type GameFolder } from "@/db/schema";
import { LevelFullError, NotFoundError } from "./errors";
import { buildTree, overflow, type LevelItem } from "./tree";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Shelf = { folders: GameFolder[]; games: Game[] };

/** Rang provisoire d'un élément qui change de niveau : la renumérotation le place à la fin du nouveau. */
export const LAST = Number.MAX_SAFE_INTEGER;

export async function readShelf(tx: Tx): Promise<Shelf> {
  return {
    folders: await tx.select().from(gameFolders).orderBy(asc(gameFolders.sortOrder), asc(gameFolders.name)),
    games: await tx.select().from(games).orderBy(asc(games.sortOrder), asc(games.name)),
  };
}

/** Refuse un changement qui remplirait trop un niveau, tel que le voit un visiteur. */
export function assertRoom(before: Shelf, after: Shelf): void {
  const visible = (s: Shelf) => buildTree(s.folders, s.games.filter((g) => g.published));
  const full = overflow(visible(before), visible(after));
  if (full) throw new LevelFullError(full.folder?.name ?? null);
}

/**
 * Un seul compteur, en profondeur (le dossier avant son contenu) : `sort_order` donne partout l'ordre de l'arbre, y compris aux
 * listes à plat (presse, admin). Seules les lignes qui changent sont écrites.
 */
async function writeOrder(tx: Tx, shelf: Shelf, tree: readonly LevelItem<Game>[]): Promise<void> {
  const folderOrder = new Map(shelf.folders.map((f) => [f.id, f.sortOrder]));
  let rank = 0;
  const walk = async (items: readonly LevelItem<Game>[]) => {
    for (const i of items) {
      const order = rank++;
      if (i.kind === "game") {
        if (i.game.sortOrder !== order) await tx.update(games).set({ sortOrder: order }).where(eq(games.id, i.game.id));
      } else {
        if (folderOrder.get(i.id) !== order) await tx.update(gameFolders).set({ sortOrder: order }).where(eq(gameFolders.id, i.id));
        await walk(i.items);
      }
    }
  };
  await walk(tree);
}

export async function renumber(tx: Tx): Promise<void> {
  const shelf = await readShelf(tx);
  await writeOrder(tx, shelf, buildTree(shelf.folders, shelf.games, { keepEmpty: true }));
}

/** Échange un jeu ou un dossier avec son voisin du même niveau ; sans effet aux extrémités. */
export async function moveInLevel(tx: Tx, kind: "game" | "folder", id: string, direction: "up" | "down"): Promise<void> {
  const shelf = await readShelf(tx);
  const tree = buildTree(shelf.folders, shelf.games, { keepEmpty: true });
  const is = (i: LevelItem<Game>) => i.kind === kind && (i.kind === "game" ? i.game.id : i.id) === id;
  const levelOf = (items: LevelItem<Game>[]): LevelItem<Game>[] | null => {
    if (items.some(is)) return items;
    for (const i of items) {
      const found = i.kind === "folder" ? levelOf(i.items) : null;
      if (found) return found;
    }
    return null;
  };
  const level = levelOf(tree);
  if (!level) throw new NotFoundError(kind === "game" ? "Jeu" : "Dossier");
  const i = level.findIndex(is);
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= level.length) return;
  [level[i], level[j]] = [level[j]!, level[i]!];
  await writeOrder(tx, shelf, tree);
}
