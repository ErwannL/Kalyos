import { asc } from "drizzle-orm";
import type { Db } from "@/db/client";
import { gameFolders, type GameFolder } from "@/db/schema";
import { listPublishedGames, type GameWithCover } from "./games";
import { buildTree, type LevelItem } from "./tree";

/** Tous les dossiers, vides compris. */
export async function listFolders(db: Db): Promise<GameFolder[]> {
  return db.select().from(gameFolders).orderBy(asc(gameFolders.sortOrder), asc(gameFolders.name));
}

/** Jeux publiés, rangés en dossiers. */
export async function publicGameTree(db: Db): Promise<LevelItem<GameWithCover>[]> {
  const [folders, games] = await Promise.all([listFolders(db), listPublishedGames(db)]);
  return buildTree(folders, games);
}
