// @vitest-environment node
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { games, media, users } from "@/db/schema";
import { MAX_UPLOAD_BYTES, detectImageMime } from "./magic";
import { LocalStorage, STORAGE_KEY_PATTERN } from "./storage";
import { UploadError, deleteMedia, uploadMedia } from "./upload";

const bytes = (...v: number[]) => new Uint8Array(v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10);
const WEBP = bytes(...ascii("RIFF"), 1, 0, 0, 0, ...ascii("WEBPVP8 "));
const AVIF = bytes(0, 0, 0, 0x18, ...ascii("ftypavif"), 0, 0, 0, 0, ...ascii("mif1avif"));
const HEIC = bytes(0, 0, 0, 0x18, ...ascii("ftypheic"), 0, 0, 0, 0, ...ascii("mif1heic"));

describe("detectImageMime (octets magiques)", () => {
  it("reconnaît png, jpeg, webp, avif", () => {
    expect(detectImageMime(PNG)).toBe("image/png");
    expect(detectImageMime(JPEG)).toBe("image/jpeg");
    expect(detectImageMime(WEBP)).toBe("image/webp");
    expect(detectImageMime(AVIF)).toBe("image/avif");
  });

  it("refuse SVG, HTML, GIF, HEIC, vide et RIFF non WebP", () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(detectImageMime(enc('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectImageMime(enc("<!doctype html><script>alert(1)</script>"))).toBeNull();
    expect(detectImageMime(enc("GIF89a......"))).toBeNull();
    expect(detectImageMime(HEIC)).toBeNull();
    expect(detectImageMime(new Uint8Array())).toBeNull();
    expect(detectImageMime(bytes(...ascii("RIFF"), 1, 0, 0, 0, ...ascii("WAVEfmt ")))).toBeNull();
  });
});

describe("upload", () => {
  let dir: string;
  let storage: LocalStorage;
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let userId: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "kalyos-up-"));
    storage = new LocalStorage(dir);
    db = await createTestDb();
    userId = "u1";
    await db.insert(users).values({ id: userId, email: "a@b.fr", name: "A", passwordHash: "x", role: "editor", createdAt: new Date() });
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const input = (b: Uint8Array, filename = "photo.png", alt: unknown = "Une photo") => ({ bytes: b, filename, alt, userId });

  it("stocke l'image sous une clé aléatoire, type tiré des octets (pas de l'extension)", async () => {
    const row = await uploadMedia(db, storage, input(JPEG, "../../etc/passwd.png"));
    expect(row.mime).toBe("image/jpeg");
    expect(row.storageKey).toMatch(STORAGE_KEY_PATTERN);
    expect(row.storageKey.endsWith(".jpg")).toBe(true);
    expect(row.filename).toBe("passwd.png");
    expect(row.size).toBe(JPEG.length);
    expect(await readdir(dir)).toEqual([row.storageKey]);
    expect((await storage.read(row.storageKey))?.length).toBe(JPEG.length);
    expect(storage.url(row.storageKey)).toBe(`/media/${row.storageKey}`);
    const other = await uploadMedia(db, storage, input(JPEG));
    expect(other.storageKey).not.toBe(row.storageKey);
  });

  it("refuse un faux .png qui est du SVG, un fichier trop gros, vide ou sans alt", async () => {
    const svg = new TextEncoder().encode("<svg onload=alert(1)></svg>");
    await expect(uploadMedia(db, storage, input(svg, "x.png"))).rejects.toThrow(UploadError);
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(PNG);
    await expect(uploadMedia(db, storage, input(big))).rejects.toThrow(/volumineux/);
    await expect(uploadMedia(db, storage, input(new Uint8Array()))).rejects.toThrow(UploadError);
    await expect(uploadMedia(db, storage, input(PNG, "a.png", "  "))).rejects.toThrow(/alternatif/);
    expect(await readdir(dir)).toEqual([]);
    expect(await db.select().from(media)).toHaveLength(0);
  });

  it("refuse les clés de stockage hors format (path traversal)", async () => {
    expect(await storage.read("../secret.png")).toBeNull();
    await expect(storage.put("../x.png", PNG)).rejects.toThrow();
    await expect(storage.delete("../x.png")).rejects.toThrow();
  });

  it("supprime le fichier, la ligne et détache la couverture des jeux", async () => {
    const row = await uploadMedia(db, storage, input(PNG));
    await db.insert(games).values({
      id: "g1", slug: "g", name: "G", pitch: "p", status: "en-cours", genre: "x", accentColor: "#000000",
      coverMediaId: row.id, updatedAt: new Date(),
    });
    await deleteMedia(db, storage, row.id);
    expect(await readdir(dir)).toEqual([]);
    expect(await db.select().from(media)).toHaveLength(0);
    expect((await db.select().from(games))[0]?.coverMediaId).toBeNull();
  });
});
