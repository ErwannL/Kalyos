import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, media, type Media } from "@/db/schema";
import { NotFoundError } from "@/lib/content/errors";
import { mediaAltSchema } from "@/lib/content/validation";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES, detectImageMime } from "./magic";
import type { MediaStorage } from "./storage";

export class UploadError extends Error {}

export async function uploadMedia(
  db: Db,
  storage: MediaStorage,
  input: { bytes: Uint8Array; filename: string; alt: unknown; userId: string },
  now = new Date(),
): Promise<Media> {
  const alt = mediaAltSchema.safeParse(input.alt);
  if (!alt.success) throw new UploadError(alt.error.issues[0]?.message ?? "Texte alternatif invalide.");
  if (input.bytes.length === 0) throw new UploadError("Fichier vide.");
  if (input.bytes.length > MAX_UPLOAD_BYTES) throw new UploadError("Fichier trop volumineux (5 Mo maximum).");
  const mime = detectImageMime(input.bytes);
  if (!mime) throw new UploadError("Type de fichier refusé : PNG, JPEG, WebP ou AVIF uniquement.");

  const storageKey = `${randomBytes(16).toString("hex")}.${ALLOWED_IMAGE_TYPES[mime]}`;
  // Nom d'origine : conservé pour l'affichage seulement, sans chemin ni caractères de contrôle.
  const filename = (input.filename.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "image";

  await storage.put(storageKey, input.bytes, mime);
  try {
    const [row] = await db
      .insert(media)
      .values({
        id: randomUUID(),
        storageKey,
        filename,
        mime,
        size: input.bytes.length,
        alt: alt.data,
        createdAt: now,
        uploadedBy: input.userId,
      })
      .returning();
    return row!;
  } catch (e) {
    await storage.delete(storageKey);
    throw e;
  }
}

export async function listMedia(db: Db): Promise<Media[]> {
  return db.select().from(media).orderBy(media.createdAt);
}

export async function updateMediaAlt(db: Db, id: string, alt: string): Promise<Media> {
  const [row] = await db.update(media).set({ alt }).where(eq(media.id, id)).returning();
  if (!row) throw new NotFoundError("Média");
  return row;
}

export async function deleteMedia(db: Db, storage: MediaStorage, id: string): Promise<Media> {
  // Détache d'abord les jeux qui l'utilisent comme couverture (indépendamment du support des clés étrangères).
  await db.update(games).set({ coverMediaId: null }).where(eq(games.coverMediaId, id));
  const [row] = await db.delete(media).where(eq(media.id, id)).returning();
  if (!row) throw new NotFoundError("Média");
  await storage.delete(row.storageKey);
  return row;
}
