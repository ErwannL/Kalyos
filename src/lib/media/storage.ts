import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { BlobStorage, createVercelBlobClient, publicBaseUrlFromToken } from "./blob-storage";

/**
 * Stockage des fichiers téléversés. En production serverless (Vercel), le disque n'est pas persistant :
 * `getStorage()` choisit `BlobStorage` (Vercel Blob, accès public, `url()` = URL du CDN) si `BLOB_READ_WRITE_TOKEN`
 * est défini, sinon `LocalStorage`. Le route handler `/media/[key]` redirige alors vers le Blob.
 */
export interface MediaStorage {
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** URL publique (relative ou absolue) à mettre dans `src`. */
  url(key: string): string;
}

/** Clé de stockage : 32 caractères hexadécimaux aléatoires + extension. Jamais dérivée du nom d'origine. */
export const STORAGE_KEY_PATTERN = /^[a-f0-9]{32}\.(png|jpg|webp|avif)$/;

/** Stockage relisible côté serveur (relais d'une route protégée). */
export interface ReadableStorage extends MediaStorage {
  read(key: string): Promise<Buffer | null>;
}

export class LocalStorage implements ReadableStorage {
  private readonly root: string;

  constructor(
    dir = process.env.UPLOAD_DIR || "data/uploads",
    private readonly keyPattern: RegExp = STORAGE_KEY_PATTERN,
  ) {
    this.root = resolve(/*turbopackIgnore: true*/ dir);
  }

  private path(key: string): string {
    if (!this.keyPattern.test(key)) throw new Error("Clé de stockage invalide.");
    return join(this.root, key);
  }

  async put(key: string, bytes: Uint8Array): Promise<void> {
    const path = this.path(key);
    await mkdir(this.root, { recursive: true });
    await writeFile(path, bytes, { flag: "wx" });
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }

  url(key: string): string {
    return `/media/${key}`;
  }

  /** Spécifique au stockage local : lecture pour le route handler. Renvoie null si absent. */
  async read(key: string): Promise<Buffer | null> {
    if (!this.keyPattern.test(key)) return null;
    try {
      return await readFile(this.path(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
}

let instance: ReadableStorage | undefined;

export function getStorage(): ReadableStorage {
  if (!instance) {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    instance = token
      ? new BlobStorage(createVercelBlobClient(token), {
          access: "public",
          prefix: "media/",
          keyPattern: STORAGE_KEY_PATTERN,
          publicBaseUrl: process.env.BLOB_PUBLIC_BASE_URL || publicBaseUrlFromToken(token) || undefined,
        })
      : new LocalStorage();
  }
  return instance;
}
