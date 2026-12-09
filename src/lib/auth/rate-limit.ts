import { createHash } from "node:crypto";
import { eq, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { loginAttempts } from "@/db/schema";

export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;

/** RGPD : la clé ne contient qu'un hash de l'adresse (login_attempts ne stocke jamais d'e-mail en clair). */
export const hashForKey = (value: string) => createHash("sha256").update(value).digest("hex");
export const emailKey = (email: string) => `email:${hashForKey(email)}`;
export const ipKey = (ip: string) => `ip:${ip}`;

/** Retourne le nombre de secondes à attendre si l'une des clés est bloquée, sinon 0. */
export async function retryAfterSeconds(
  db: Db,
  keys: string[],
  now = new Date(),
  max = MAX_FAILURES,
): Promise<number> {
  let wait = 0;
  for (const key of keys) {
    const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key)).limit(1);
    if (!row) continue;
    const resetAt = row.windowStart.getTime() + WINDOW_MS;
    if (row.count >= max && resetAt > now.getTime()) {
      wait = Math.max(wait, Math.ceil((resetAt - now.getTime()) / 1000));
    }
  }
  return wait;
}

export async function recordFailure(db: Db, keys: string[], now = new Date()) {
  for (const key of keys) {
    const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key)).limit(1);
    if (!row) {
      await db
        .insert(loginAttempts)
        .values({ key, count: 1, windowStart: now })
        .onConflictDoUpdate({ target: loginAttempts.key, set: { count: 1, windowStart: now } });
    } else if (row.windowStart.getTime() + WINDOW_MS <= now.getTime()) {
      await db.update(loginAttempts).set({ count: 1, windowStart: now }).where(eq(loginAttempts.key, key));
    } else {
      await db
        .update(loginAttempts)
        .set({ count: row.count + 1 })
        .where(eq(loginAttempts.key, key));
    }
  }
}

export async function clearFailures(db: Db, keys: string[]) {
  for (const key of keys) await db.delete(loginAttempts).where(eq(loginAttempts.key, key));
}

/** Rétention des compteurs : toutes les fenêtres durent au plus 1 h ; au-delà de 24 h une ligne (et l'IP qu'elle porte) n'a plus d'usage. */
export const RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;

export async function purgeStaleRateLimits(db: Db, now = new Date()): Promise<number> {
  const res = await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.windowStart, new Date(now.getTime() - RATE_LIMIT_RETENTION_MS)))
    .returning({ key: loginAttempts.key });
  return res.length;
}
