import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { loginAttempts } from "@/db/schema";

/**
 * Fenêtre fixe, atomique (un seul UPSERT), réutilisant la table `login_attempts`.
 * Retourne 0 si la requête est autorisée, sinon le nombre de secondes à attendre.
 */
export async function hitRateLimit(db: Db, key: string, max: number, windowMs: number, now = new Date()): Promise<number> {
  const t = now.getTime();
  const [row] = await db
    .insert(loginAttempts)
    .values({ key, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: loginAttempts.key,
      set: {
        count: sql`CASE WHEN ${loginAttempts.windowStart} + ${windowMs} <= ${t} THEN 1 ELSE ${loginAttempts.count} + 1 END`,
        windowStart: sql`CASE WHEN ${loginAttempts.windowStart} + ${windowMs} <= ${t} THEN ${t} ELSE ${loginAttempts.windowStart} END`,
      },
    })
    .returning();
  if (!row || row.count <= max) return 0;
  return Math.max(1, Math.ceil((row.windowStart.getTime() + windowMs - t) / 1000));
}

export const SCORE_LIMIT_MAX = 30;
export const SCORE_LIMIT_WINDOW_MS = 60 * 1000;
export const scoreLimitKey = (playerId: string) => `score-submit:${playerId}`;
