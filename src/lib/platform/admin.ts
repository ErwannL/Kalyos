import { randomUUID } from "node:crypto";
import { and, asc, count, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { achievements, leaderboardScores, leaderboards, type Achievement, type Leaderboard } from "@/db/schema";
import { NotFoundError, isUniqueViolation } from "@/lib/content/errors";
import type { AchievementInput, LeaderboardInput } from "./validation";

export class KeyTakenError extends Error {
  constructor() {
    super("Cette clé est déjà utilisée pour ce jeu.");
  }
}

export const listGameAchievements = (db: Db, gameId: string): Promise<Achievement[]> =>
  db.select().from(achievements).where(eq(achievements.gameId, gameId)).orderBy(asc(achievements.createdAt), asc(achievements.key));

export const listGameLeaderboards = (db: Db, gameId: string): Promise<Leaderboard[]> =>
  db.select().from(leaderboards).where(eq(leaderboards.gameId, gameId)).orderBy(asc(leaderboards.createdAt), asc(leaderboards.key));

/** Création (id vide) ou édition (la clé ne change jamais : les jeux la référencent dans leur code). */
export async function saveAchievement(db: Db, gameId: string, input: AchievementInput, now = new Date()): Promise<Achievement> {
  if (input.id) {
    const [row] = await db
      .update(achievements)
      .set({ name: input.name, description: input.description, hidden: input.hidden })
      .where(and(eq(achievements.id, input.id), eq(achievements.gameId, gameId)))
      .returning();
    if (!row) throw new NotFoundError("Succès");
    return row;
  }
  try {
    const [row] = await db
      .insert(achievements)
      .values({ id: randomUUID(), gameId, key: input.key, name: input.name, description: input.description, hidden: input.hidden, createdAt: now })
      .returning();
    return row!;
  } catch (e) {
    if (isUniqueViolation(e)) throw new KeyTakenError();
    throw e;
  }
}

/** Création ou édition ; l'ordre est figé à la création (le changer fausserait les « meilleurs scores »). */
export async function saveLeaderboard(db: Db, gameId: string, input: LeaderboardInput, now = new Date()): Promise<Leaderboard> {
  if (input.id) {
    const [row] = await db
      .update(leaderboards)
      .set({ name: input.name, minScore: input.minScore, maxScore: input.maxScore })
      .where(and(eq(leaderboards.id, input.id), eq(leaderboards.gameId, gameId)))
      .returning();
    if (!row) throw new NotFoundError("Classement");
    return row;
  }
  try {
    const [row] = await db
      .insert(leaderboards)
      .values({ id: randomUUID(), gameId, key: input.key, name: input.name, order: input.order, minScore: input.minScore, maxScore: input.maxScore, createdAt: now })
      .returning();
    return row!;
  } catch (e) {
    if (isUniqueViolation(e)) throw new KeyTakenError();
    throw e;
  }
}

export async function deleteAchievement(db: Db, gameId: string, id: string): Promise<void> {
  const res = await db.delete(achievements).where(and(eq(achievements.id, id), eq(achievements.gameId, gameId))).returning({ id: achievements.id });
  if (!res[0]) throw new NotFoundError("Succès");
}

export async function deleteLeaderboard(db: Db, gameId: string, id: string): Promise<void> {
  const res = await db.delete(leaderboards).where(and(eq(leaderboards.id, id), eq(leaderboards.gameId, gameId))).returning({ id: leaderboards.id });
  if (!res[0]) throw new NotFoundError("Classement");
}

export async function countScores(db: Db, leaderboardId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(leaderboardScores).where(eq(leaderboardScores.leaderboardId, leaderboardId));
  return row?.n ?? 0;
}
