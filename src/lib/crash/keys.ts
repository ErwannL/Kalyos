import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { crashIngestKeys, games, type Game } from "@/db/schema";

export const INGEST_KEY_PREFIX = "kck_";

export const generateIngestKey = (): string => INGEST_KEY_PREFIX + randomBytes(24).toString("base64url");

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Comparaison à temps constant (sur les SHA-256, donc indépendante de la longueur). */
export function keysMatch(provided: string, expected: string): boolean {
  return timingSafeEqual(digest(provided), digest(expected));
}

const DUMMY = generateIngestKey();

/**
 * Jeu (publié ou non : un jeu en développement envoie déjà des crashs) dont la clé d'ingestion correspond.
 * Renvoie null pour un jeu inconnu, sans clé, ou une mauvaise clé (le comparatif est fait dans tous les cas).
 */
export async function findGameByIngestKey(db: Db, slug: string, provided: string | null): Promise<Game | null> {
  const [row] = await db
    .select({ game: games, key: crashIngestKeys.key })
    .from(games)
    .leftJoin(crashIngestKeys, eq(crashIngestKeys.gameId, games.id))
    .where(eq(games.slug, slug))
    .limit(1);
  const ok = keysMatch(provided ?? "", row?.key ?? DUMMY);
  return row?.key && provided && ok ? row.game : null;
}

export async function getIngestKey(db: Db, gameId: string): Promise<string | null> {
  const [row] = await db.select({ key: crashIngestKeys.key }).from(crashIngestKeys).where(eq(crashIngestKeys.gameId, gameId)).limit(1);
  return row?.key ?? null;
}

/** Génère ou fait tourner la clé : l'ancienne cesse immédiatement de fonctionner. */
export async function rotateIngestKey(db: Db, gameId: string, now = new Date()): Promise<string> {
  const key = generateIngestKey();
  await db
    .insert(crashIngestKeys)
    .values({ gameId, key, rotatedAt: now })
    .onConflictDoUpdate({ target: crashIngestKeys.gameId, set: { key, rotatedAt: now } });
  return key;
}
