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

export const SAVE_WRITE_LIMIT_DEFAULT = 30;
export const SAVE_WRITE_WINDOW_MS = 60 * 1000;
/** Clé non personnelle : identifiants internes joueur + jeu (aucun e-mail ni IP). */
export const saveWriteKey = (playerId: string, gameId: string) => `save-write:${playerId}:${gameId}`;
export const saveWriteKeyPrefix = (playerId: string) => `save-write:${playerId}:`;

/** Écritures de sauvegarde autorisées par minute (variable SAVE_WRITE_LIMIT_PER_MIN, entier ≥ 1 ; sinon 30). */
export function saveWriteLimit(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.SAVE_WRITE_LIMIT_PER_MIN);
  return Number.isInteger(n) && n >= 1 ? n : SAVE_WRITE_LIMIT_DEFAULT;
}
