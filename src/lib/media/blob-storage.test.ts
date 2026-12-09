// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CRASH_KEY_PATTERN, newCrashStorageKey } from "@/lib/crash/storage";
import { BlobStorage, publicBaseUrlFromToken, type BlobClient } from "./blob-storage";
import { STORAGE_KEY_PATTERN } from "./storage";

/** Client factice en mémoire : aucun appel réseau. */
class FakeClient implements BlobClient {
  files = new Map<string, { body: Uint8Array; access: string; contentType: string }>();
  async put(pathname: string, body: Uint8Array, o: { access: "public" | "private"; contentType: string }) {
    if (this.files.has(pathname)) throw new Error("exists");
    this.files.set(pathname, { body, ...o });
  }
  async del(pathname: string) {
    this.files.delete(pathname);
  }
  async get(pathname: string) {
    const f = this.files.get(pathname);
    return f ? Buffer.from(f.body) : null;
  }
}

const KEY = "a".repeat(32) + ".png";
const BASE = "https://store123.public.blob.vercel-storage.com";
const TOKEN = "vercel_blob_rw_Store123_secret";

describe("BlobStorage (média public)", () => {
  let client: FakeClient;
  let storage: BlobStorage;
  beforeEach(() => {
    client = new FakeClient();
    storage = new BlobStorage(client, { access: "public", prefix: "media/", keyPattern: STORAGE_KEY_PATTERN, publicBaseUrl: BASE });
  });

  it("dépose en accès public avec le type MIME, et renvoie l'URL du Blob", async () => {
    await storage.put(KEY, new Uint8Array([1, 2]), "image/png");
    expect(client.files.get(`media/${KEY}`)).toMatchObject({ access: "public", contentType: "image/png" });
    expect(storage.url(KEY)).toBe(`${BASE}/media/${KEY}`);
    expect((await storage.read(KEY))?.length).toBe(2);
  });

  it("supprime le blob", async () => {
    await storage.put(KEY, new Uint8Array([1]), "image/png");
    await storage.delete(KEY);
    expect(client.files.size).toBe(0);
    expect(await storage.read(KEY)).toBeNull();
  });

  it("refuse une clé invalide sans appeler le client", async () => {
    await expect(storage.put("../x.png", new Uint8Array(), "image/png")).rejects.toThrow();
    await expect(storage.delete("media/x.png")).rejects.toThrow();
    expect(await storage.read("../x.png")).toBeNull();
    expect(client.files.size).toBe(0);
  });
});

describe("BlobStorage (archive de crash)", () => {
  it("accès privé : pas d'URL publique, lecture par relais serveur, suppression effective", async () => {
    const client = new FakeClient();
    const storage = new BlobStorage(client, { access: "private", prefix: "crash/", keyPattern: CRASH_KEY_PATTERN });
    const key = newCrashStorageKey();
    await storage.put(key, new Uint8Array([9]), "application/octet-stream");
    expect(client.files.get(`crash/${key}`)?.access).toBe("private");
    expect(() => storage.url(key)).toThrow();
    expect((await storage.read(key))?.[0]).toBe(9);
    await storage.delete(key);
    expect(client.files.size).toBe(0);
  });

  it("clés aléatoires non devinables", () => {
    expect(newCrashStorageKey()).not.toBe(newCrashStorageKey());
    expect(newCrashStorageKey()).toMatch(CRASH_KEY_PATTERN);
  });
});

describe("sélection automatique", () => {
  it("dérive l'origine publique du jeton", () => {
    expect(publicBaseUrlFromToken(TOKEN)).toBe(BASE);
    expect(publicBaseUrlFromToken("n-importe-quoi")).toBeNull();
  });

  it("LocalStorage sans jeton, BlobStorage avec jeton", async () => {
    const prev = { ...process.env };
    try {
      delete process.env.BLOB_READ_WRITE_TOKEN;
      delete process.env.BLOB_CRASH_READ_WRITE_TOKEN;
      const { getStorage: fresh } = await freshModules();
      expect(fresh().constructor.name).toBe("LocalStorage");
      process.env.BLOB_READ_WRITE_TOKEN = TOKEN;
      const m = await freshModules();
      expect(m.getStorage().constructor.name).toBe("BlobStorage");
      expect(m.getStorage().url(KEY)).toBe(`${BASE}/media/${KEY}`);
      expect(m.getCrashStorage().constructor.name).toBe("BlobStorage");
    } finally {
      process.env = prev;
    }
  });
});

async function freshModules() {
  vi.resetModules();
  const [s, c] = await Promise.all([import("./storage"), import("@/lib/crash/storage")]);
  return { getStorage: s.getStorage, getCrashStorage: c.getCrashStorage };
}
