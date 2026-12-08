import { randomBytes } from "node:crypto";
import { LocalStorage } from "@/lib/media/storage";

/** Clés des archives de crash : 32 hex aléatoires + `.cr1`. Jamais dérivées d'une entrée du client. */
export const CRASH_KEY_PATTERN = /^[a-f0-9]{32}\.cr1$/;

export const newCrashStorageKey = (): string => `${randomBytes(16).toString("hex")}.cr1`;

let instance: LocalStorage | undefined;

/**
 * Stockage des archives brutes : dossier distinct des médias publics (`CRASH_UPLOAD_DIR`, défaut `data/crash-reports`).
 * Aucune route publique ne le sert : seul le téléchargement admin (`requireUser`) le lit.
 */
export function getCrashStorage(): LocalStorage {
  instance ??= new LocalStorage(process.env.CRASH_UPLOAD_DIR || "data/crash-reports", CRASH_KEY_PATTERN);
  return instance;
}
