import { del, get, put } from "@vercel/blob";
import type { MediaStorage, ReadableStorage } from "./storage";

/** Sous-ensemble de `@vercel/blob` utilisé ici : permet d'injecter un client factice dans les tests. */
export interface BlobClient {
  put(
    pathname: string,
    body: Uint8Array,
    opts: { access: "public" | "private"; contentType: string },
  ): Promise<void>;
  del(pathname: string): Promise<void>;
  /** Contenu d'un blob, ou null s'il n'existe pas. Pour un blob public, `url` est celle du CDN. */
  get(pathname: string, opts: { access: "public" | "private"; url: string | null }): Promise<Buffer | null>;
}

export type BlobAccess = "public" | "private";

export interface BlobStorageOptions {
  access: BlobAccess;
  /** Préfixe de chemin dans le store (ex. `media/`, `crash/`). */
  prefix: string;
  keyPattern: RegExp;
  /** Origine publique du store (`https://<id>.public.blob.vercel-storage.com`). Requise pour `url()` en accès public. */
  publicBaseUrl?: string;
}

/**
 * Stockage Vercel Blob. Les clés sont validées par `keyPattern` avant tout appel (pas de traversée de chemin,
 * pas de collision avec d'autres préfixes). `url()` n'est disponible qu'en accès public ; en accès privé,
 * seul `read()` (relais côté serveur derrière une route protégée) donne accès au contenu.
 */
export class BlobStorage implements MediaStorage, ReadableStorage {
  constructor(
    private readonly client: BlobClient,
    private readonly opts: BlobStorageOptions,
  ) {}

  private pathname(key: string): string {
    if (!this.opts.keyPattern.test(key)) throw new Error("Clé de stockage invalide.");
    return `${this.opts.prefix}${key}`;
  }

  async put(key: string, bytes: Uint8Array, mime = "application/octet-stream"): Promise<void> {
    await this.client.put(this.pathname(key), bytes, { access: this.opts.access, contentType: mime });
  }

  async delete(key: string): Promise<void> {
    await this.client.del(this.pathname(key));
  }

  url(key: string): string {
    if (this.opts.access !== "public" || !this.opts.publicBaseUrl) {
      throw new Error("Ce stockage n'expose pas d'URL publique.");
    }
    return `${this.opts.publicBaseUrl}/${this.pathname(key)}`;
  }

  async read(key: string): Promise<Buffer | null> {
    if (!this.opts.keyPattern.test(key)) return null;
    const pathname = this.pathname(key);
    const url = this.opts.access === "public" ? this.url(key) : null;
    return this.client.get(pathname, { access: this.opts.access, url });
  }
}

/** Origine publique d'un store à partir du jeton `vercel_blob_rw_<storeId>_<secret>`. Null si le format est inconnu. */
export function publicBaseUrlFromToken(token: string): string | null {
  const storeId = token.split("_")[3];
  return storeId ? `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com` : null;
}

/** Client réel : `@vercel/blob` avec un jeton explicite (un jeton = un store, public ou privé). */
export function createVercelBlobClient(token: string): BlobClient {
  return {
    async put(pathname, body, { access, contentType }) {
      await put(pathname, Buffer.from(body), {
        access,
        contentType,
        token,
        addRandomSuffix: false,
        allowOverwrite: false,
      });
    },
    async del(pathname) {
      await del(pathname, { token });
    },
    async get(pathname, { access, url }) {
      if (access === "private") {
        const res = await get(pathname, { access: "private", token });
        if (!res || res.statusCode !== 200) return null;
        return Buffer.from(await new Response(res.stream).arrayBuffer());
      }
      const res = await fetch(url ?? pathname);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Lecture Blob impossible (${res.status}).`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}
