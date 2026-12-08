import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

/**
 * Stockage des fichiers téléversés.
 *
 * Point d'extension (Vercel Blob) : le disque local n'est pas persistant sur Vercel. Pour la production
 * serverless, ajouter une classe `BlobStorage implements MediaStorage` (package `@vercel/blob`) dont
 * `put` appelle `put(key, bytes, { access: "public", contentType })`, `delete` appelle `del(url)` et `url`
 * renvoie l'URL publique du blob ; puis la choisir dans `getStorage()` (ex. selon `BLOB_READ_WRITE_TOKEN`).
 * Le route handler `/media/[key]` ne sert que `LocalStorage` : avec un stockage distant, `url()` renvoie
 * directement l'URL du CDN et le handler n'est plus utilisé. Non implémenté ici.
 */
export interface MediaStorage {
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** URL publique (relative ou absolue) à mettre dans `src`. */
  url(key: string): string;
}

/** Clé de stockage : 32 caractères hexadécimaux aléatoires + extension. Jamais dérivée du nom d'origine. */
export const STORAGE_KEY_PATTERN = /^[a-f0-9]{32}\.(png|jpg|webp|avif)$/;

export class LocalStorage implements MediaStorage {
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

let instance: LocalStorage | undefined;

export function getStorage(): LocalStorage {
  instance ??= new LocalStorage();
  return instance;
}
