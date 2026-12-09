import { randomBytes } from "node:crypto";
import { BlobStorage, createVercelBlobClient, publicBaseUrlFromToken } from "@/lib/media/blob-storage";
import { LocalStorage, type ReadableStorage } from "@/lib/media/storage";

/** Clés des archives de crash : 32 hex aléatoires + `.cr1`. Jamais dérivées d'une entrée du client. */
export const CRASH_KEY_PATTERN = /^[a-f0-9]{32}\.cr1$/;

export const newCrashStorageKey = (): string => `${randomBytes(16).toString("hex")}.cr1`;

let instance: ReadableStorage | undefined;

/**
 * Stockage des archives brutes. Aucune route publique ne le sert : seul le téléchargement admin (`requireUser`) le lit.
 * - `BLOB_CRASH_READ_WRITE_TOKEN` (store Vercel Blob **privé**) : accès `private`, rien n'est joignable sans jeton.
 * - sinon `BLOB_READ_WRITE_TOKEN` (store public) : chemin `crash/<32 hex aléatoires>.cr1`, non devinable et jamais
 *   communiqué hors base ; la route admin relaie le contenu côté serveur. Limite : quiconque connaîtrait l'URL
 *   (fuite de base ou de logs) pourrait télécharger l'archive ; préférer un store privé dédié.
 * - sinon dossier local `CRASH_UPLOAD_DIR` (défaut `data/crash-reports`).
 */
export function getCrashStorage(): ReadableStorage {
  if (!instance) {
    const privateToken = process.env.BLOB_CRASH_READ_WRITE_TOKEN;
    const publicToken = process.env.BLOB_READ_WRITE_TOKEN;
    const token = privateToken || publicToken;
    instance = token
      ? new BlobStorage(createVercelBlobClient(token), {
          access: privateToken ? "private" : "public",
          prefix: "crash/",
          keyPattern: CRASH_KEY_PATTERN,
          publicBaseUrl: privateToken ? undefined : publicBaseUrlFromToken(token) ?? undefined,
        })
      : new LocalStorage(process.env.CRASH_UPLOAD_DIR || "data/crash-reports", CRASH_KEY_PATTERN);
  }
  return instance;
}
