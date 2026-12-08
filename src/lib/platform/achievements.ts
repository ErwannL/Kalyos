import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { achievements, playerAchievements } from "@/db/schema";
import { ApiError } from "@/lib/api/v1";

export type AchievementView = {
  key: string;
  hidden: boolean;
  /** `null` pour un succès caché non débloqué. */
  name: string | null;
  description: string | null;
  unlocked: boolean;
  unlocked_at: string | null;
};

/** Succès du jeu avec l'état du joueur ; les cachés non débloqués n'exposent ni nom ni description. */
export async function listAchievements(db: Db, playerId: string, gameId: string): Promise<AchievementView[]> {
  const rows = await db
    .select({ a: achievements, unlockedAt: playerAchievements.unlockedAt })
    .from(achievements)
    .leftJoin(
      playerAchievements,
      and(eq(playerAchievements.achievementId, achievements.id), eq(playerAchievements.playerId, playerId)),
    )
    .where(eq(achievements.gameId, gameId))
    .orderBy(asc(achievements.createdAt), asc(achievements.key));
  return rows.map(({ a, unlockedAt }) => {
    const reveal = !a.hidden || unlockedAt !== null;
    return {
      key: a.key,
      hidden: a.hidden,
      name: reveal ? a.name : null,
      description: reveal ? a.description : null,
      unlocked: unlockedAt !== null,
      unlocked_at: unlockedAt ? unlockedAt.toISOString() : null,
    };
  });
}

/** Débloque un succès. Idempotent : un second appel renvoie la date d'origine (`newly_unlocked: false`). */
export async function unlockAchievement(db: Db, playerId: string, gameId: string, key: string, now = new Date()) {
  const [a] = await db
    .select()
    .from(achievements)
    .where(and(eq(achievements.gameId, gameId), eq(achievements.key, key)))
    .limit(1);
  if (!a) throw new ApiError(404, "not_found", "Succès inconnu pour ce jeu.");
  const inserted = await db
    .insert(playerAchievements)
    .values({ id: randomUUID(), playerId, achievementId: a.id, unlockedAt: now })
    .onConflictDoNothing()
    .returning({ unlockedAt: playerAchievements.unlockedAt });
  let unlockedAt = inserted[0]?.unlockedAt;
  if (!unlockedAt) {
    const [existing] = await db
      .select({ unlockedAt: playerAchievements.unlockedAt })
      .from(playerAchievements)
      .where(and(eq(playerAchievements.playerId, playerId), eq(playerAchievements.achievementId, a.id)))
      .limit(1);
    unlockedAt = existing?.unlockedAt ?? now;
  }
  return {
    key: a.key,
    name: a.name,
    description: a.description,
    unlocked: true as const,
    unlocked_at: unlockedAt.toISOString(),
    newly_unlocked: inserted.length > 0,
  };
}
