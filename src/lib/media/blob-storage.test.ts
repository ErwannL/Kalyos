// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { crashReports, games, media, users } from "@/db/schema";
import { ingestUnrealCrash } from "@/lib/crash/ingest";
import { sampleCrashArchive } from "@/lib/crash/test-archive";
import { uploadMedia, deleteMedia } from "./upload";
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
      expect(m.getCrashStorage()).toBeNull();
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

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const GAME = { id: "g1", slug: "g" };

async function seedGame(db: Awaited<ReturnType<typeof createTestDb>>) {
  await db.insert(games).values({ id: GAME.id, slug: GAME.slug, name: "G", pitch: "p", status: "en-cours", genre: "x", accentColor: "#000000", published: true, updatedAt: new Date() });
}

describe("intégration avec client factice (sans réseau)", () => {
  it("deleteMedia supprime le blob", async () => {
    const db = await createTestDb();
    await db.insert(users).values({ id: "u1", email: "a@b.fr", name: "A", passwordHash: "x", role: "editor", createdAt: new Date() });
    const client = new FakeClient();
    const storage = new BlobStorage(client, { access: "public", prefix: "media/", keyPattern: STORAGE_KEY_PATTERN, publicBaseUrl: BASE });
    const row = await uploadMedia(db, storage, { bytes: PNG, filename: "a.png", alt: "alt", userId: "u1" });
    expect(client.files.size).toBe(1);
    await deleteMedia(db, storage, row.id);
    expect(client.files.size).toBe(0);
    expect(await db.select().from(media)).toHaveLength(0);
  });

  it("ingestion : archive dans le store privé, rollback supprime le blob", async () => {
    const db = await createTestDb();
    await seedGame(db);
    const client = new FakeClient();
    const storage = new BlobStorage(client, { access: "private", prefix: "crash/", keyPattern: CRASH_KEY_PATTERN });
    const archive = sampleCrashArchive({ guid: "B-1" });
    await ingestUnrealCrash({ db, storage }, { game: GAME, archive, appVersion: "1.0.0" });
    expect([...client.files.values()].map((f) => f.access)).toEqual(["private"]);
    const [row] = await db.select().from(crashReports);
    expect(client.files.has(`crash/${row!.storageKey}`)).toBe(true);

    // Échec en base après l'écriture (jeu inconnu : clé étrangère) : le blob orphelin est supprimé.
    const before = client.files.size;
    await expect(
      ingestUnrealCrash({ db, storage }, { game: { id: "absent" }, archive: sampleCrashArchive({ guid: "B-2" }), appVersion: "1.0.0" }),
    ).rejects.toThrow();
    expect(client.files.size).toBe(before);
  });

  it("sans store privé : rapport enregistré sans archive, avertissement sans secret", async () => {
    const db = await createTestDb();
    await seedGame(db);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = await ingestUnrealCrash({ db, storage: null }, { game: GAME, archive: sampleCrashArchive({ guid: "N-1" }), appVersion: "1.0.0" });
    const [row] = await db.select().from(crashReports);
    expect(row).toMatchObject({ id: r.id, storageKey: null, appVersion: "1.0.0" });
    expect(row!.archiveSize).toBeGreaterThan(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/archive non conservée/);
    warn.mockRestore();
  });

  it("échec du store privé : rapport enregistré sans archive, avertissement sans secret", async () => {
    const db = await createTestDb();
    await seedGame(db);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = { put: async () => { throw new Error("boom vercel_blob_rw_Priv_secret"); }, delete: async () => undefined };
    const r = await ingestUnrealCrash({ db, storage: failing }, { game: GAME, archive: sampleCrashArchive({ guid: "F-1" }), appVersion: "1.0.0" });
    const [row] = await db.select().from(crashReports);
    expect(row).toMatchObject({ id: r.id, storageKey: null, archiveFailed: true });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/échec du stockage/);
    expect(String(warn.mock.calls[0]![0])).not.toContain("secret");
    warn.mockRestore();
  });

  it("getCrashStorage : jamais de store public (null sans jeton privé), privé si jeton crash", async () => {
    const prev = { ...process.env };
    try {
      delete process.env.BLOB_CRASH_READ_WRITE_TOKEN;
      process.env.BLOB_READ_WRITE_TOKEN = TOKEN;
      expect((await freshModules()).getCrashStorage()).toBeNull();
      process.env.BLOB_CRASH_READ_WRITE_TOKEN = "vercel_blob_rw_Priv_secret";
      const s = (await freshModules()).getCrashStorage();
      expect(s?.constructor.name).toBe("BlobStorage");
      expect(() => s!.url(newCrashStorageKey())).toThrow();
    } finally {
      process.env = prev;
    }
  });
});
