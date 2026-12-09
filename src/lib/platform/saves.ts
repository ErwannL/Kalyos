import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { MAX_SAVE_BYTES, cloudSaves, type CloudSave } from "@/db/schema";
import { ApiError } from "@/lib/api/v1";
import type { z } from "zod";
import { SAVE_WRITE_WINDOW_MS, hitRateLimit, saveWriteKey, saveWriteLimit } from "./rate-limit";
import type { putSaveSchema } from "./validation";

export const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

export type SaveMeta = { slot: number; version: number; checksum: string; size: number; updated_at: string };

const meta = (s: CloudSave): SaveMeta => ({
  slot: s.slot,
  version: s.version,
  checksum: s.checksum,
  size: Buffer.byteLength(s.data, "utf8"),
  updated_at: s.updatedAt.toISOString(),
});

/** Limite les écritures (PUT et DELETE) : 429 `rate_limited` + `Retry-After` au-delà de la limite par joueur et par jeu. */
async function enforceSaveWriteLimit(db: Db, playerId: string, gameId: string, now: Date) {
  const wait = await hitRateLimit(db, saveWriteKey(playerId, gameId), saveWriteLimit(), SAVE_WRITE_WINDOW_MS, now);
  if (wait > 0) {
    throw new ApiError(429, "rate_limited", "Trop d'écritures de sauvegarde. Réessayez plus tard.", { "Retry-After": String(wait) });
  }
}

export const saveBody = (s: CloudSave) => ({ ...meta(s), data: JSON.parse(s.data) as unknown });

const where = (playerId: string, gameId: string, slot: number) =>
  and(eq(cloudSaves.playerId, playerId), eq(cloudSaves.gameId, gameId), eq(cloudSaves.slot, slot));

/** Métadonnées de toutes les sauvegardes du joueur pour ce jeu (sans les données). */
export async function listSaves(db: Db, playerId: string, gameId: string): Promise<SaveMeta[]> {
  const rows = await db
    .select()
    .from(cloudSaves)
    .where(and(eq(cloudSaves.playerId, playerId), eq(cloudSaves.gameId, gameId)))
    .orderBy(asc(cloudSaves.slot));
  return rows.map(meta);
}

export async function getSave(db: Db, playerId: string, gameId: string, slot: number): Promise<CloudSave | null> {
  const [row] = await db.select().from(cloudSaves).where(where(playerId, gameId, slot)).limit(1);
  return row ?? null;
}

/**
 * Écrit une sauvegarde avec concurrence optimiste : `version` doit égaler la version courante (0 si
 * l'emplacement est vide), sinon 409 `conflict` avec la version du serveur. L'écriture est atomique
 * (UPDATE ... WHERE version = attendue, ou INSERT protégé par l'unicité).
 */
export async function putSave(
  db: Db,
  playerId: string,
  gameId: string,
  slot: number,
  input: z.infer<typeof putSaveSchema>,
  now = new Date(),
): Promise<CloudSave> {
  await enforceSaveWriteLimit(db, playerId, gameId, now);
  const text = JSON.stringify(input.data);
  if (Buffer.byteLength(text, "utf8") > MAX_SAVE_BYTES) {
    throw new ApiError(413, "payload_too_large", `Sauvegarde trop volumineuse (${MAX_SAVE_BYTES} octets maximum).`);
  }
  const checksum = sha256Hex(text);
  const conflict = async () => {
    const current = await getSave(db, playerId, gameId, slot);
    return new ApiError(
      409,
      "conflict",
      "La sauvegarde du serveur a changé : relisez-la avant d'écrire.",
      {},
      { server_version: current?.version ?? 0 },
    );
  };

  if (input.version === 0) {
    const inserted = await db
      .insert(cloudSaves)
      .values({ id: randomUUID(), playerId, gameId, slot, data: text, version: 1, checksum, updatedAt: now })
      .onConflictDoNothing()
      .returning();
    if (!inserted[0]) throw await conflict();
    return inserted[0];
  }
  const updated = await db
    .update(cloudSaves)
    .set({ data: text, version: input.version + 1, checksum, updatedAt: now })
    .where(and(where(playerId, gameId, slot), eq(cloudSaves.version, input.version)))
    .returning();
  if (!updated[0]) throw await conflict();
  return updated[0];
}

export async function deleteSave(db: Db, playerId: string, gameId: string, slot: number, now = new Date()): Promise<void> {
  await enforceSaveWriteLimit(db, playerId, gameId, now);
  await db.delete(cloudSaves).where(where(playerId, gameId, slot));
}
