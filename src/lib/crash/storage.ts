import { randomBytes } from "node:crypto";
import { BlobStorage, createVercelBlobClient } from "@/lib/media/blob-storage";
import { LocalStorage, type ReadableStorage } from "@/lib/media/storage";

/** Clés des archives de crash : 32 hex aléatoires + `.cr1`. Jamais dérivées d'une entrée du client. */
export const CRASH_KEY_PATTERN = /^[a-f0-9]{32}\.cr1$/;

export const newCrashStorageKey = (): string => `${randomBytes(16).toString("hex")}.cr1`;

let instance: ReadableStorage | null | undefined;

/**
 * Stockage des archives brutes. Aucune route publique ne le sert : seul le téléchargement admin (`requireUser`) le lit.
 * - `BLOB_CRASH_READ_WRITE_TOKEN` (store Vercel Blob **privé**) : accès `private`, rien n'est joignable sans jeton.
 * - `BLOB_READ_WRITE_TOKEN` seul (store public) : renvoie `null`. Aucune archive n'est écrite dans un store public,
 *   même sous un chemin aléatoire : l'ingestion enregistre le rapport sans l'archive.
 * - sinon dossier local `CRASH_UPLOAD_DIR` (défaut `data/crash-reports`).
 */
export function getCrashStorage(): ReadableStorage | null {
  if (instance === undefined) {
    const privateToken = process.env.BLOB_CRASH_READ_WRITE_TOKEN;
    if (privateToken) {
      instance = new BlobStorage(createVercelBlobClient(privateToken), {
        access: "private",
        prefix: "crash/",
        keyPattern: CRASH_KEY_PATTERN,
      });
    } else if (process.env.BLOB_READ_WRITE_TOKEN) {
      instance = null;
    } else {
      instance = new LocalStorage(process.env.CRASH_UPLOAD_DIR || "data/crash-reports", CRASH_KEY_PATTERN);
    }
  }
  return instance;
}
