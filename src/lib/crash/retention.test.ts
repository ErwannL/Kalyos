// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { auditLog, crashGroups, crashReports, games, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { LocalStorage, type MediaStorage } from "@/lib/media/storage";
import { CRASH_KEY_PATTERN, newCrashStorageKey } from "./storage";
import { crashRetentionDays, deleteCrashGroup, purgeExpiredCrashReports } from "./retention";

vi.mock("server-only", () => ({}));
type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const dir = mkdtempSync(join(tmpdir(), "kalyos-retention-"));
const storage = new LocalStorage(dir, CRASH_KEY_PATTERN);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = new Date("2026-12-09T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(games).values({ id: "g1", slug: "g", name: "G", pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: NOW });
  await db.insert(users).values({ id: "u1", email: "o@x.fr", name: "Owner", role: "owner", passwordHash: "x", createdAt: NOW });
});

async function addGroup(id: string) {
  await db.insert(crashGroups).values({ id, gameId: "g1", signature: `sig-${id}`, title: id, crashType: "Crash", firstSeenAt: NOW, lastSeenAt: NOW, count: 1 });
}
async function addReport(id: string, groupId: string, receivedAt: Date, withArchive = true) {
  let storageKey: string | null = null;
  if (withArchive) {
    storageKey = newCrashStorageKey();
    await storage.put(storageKey, Buffer.from("x"));
  }
  await db.insert(crashReports).values({ id, groupId, gameId: "g1", appVersion: "1.0", platform: "Win64", engineVersion: "5", receivedAt, storageKey, archiveSize: 1 });
  return storageKey;
}

describe("crashRetentionDays", () => {
  it("90 par défaut, valeur valide acceptée, valeur invalide ignorée", () => {
    expect(crashRetentionDays(undefined)).toBe(90);
    expect(crashRetentionDays("30")).toBe(30);
    for (const bad of ["", "0", "-5", "abc", "1.5", "99999"]) expect(crashRetentionDays(bad)).toBe(90);
  });
});

describe("purgeExpiredCrashReports", () => {
  it("supprime rapports et archives expirés, garde les récents, supprime les groupes vides seulement", async () => {
    await addGroup("vide");
    await addGroup("mixte");
    const oldKey = await addReport("r-old", "vide", daysAgo(100));
    const oldKey2 = await addReport("r-old2", "mixte", daysAgo(91));
    const freshKey = await addReport("r-new", "mixte", daysAgo(10));
    await addReport("r-noarchive", "vide", daysAgo(200), false);

    const res = await purgeExpiredCrashReports(db, storage, NOW, 90);
    expect(res).toEqual({ reports: 3, archives: 2, groups: 1, failedArchives: 0 });
    expect((await db.select().from(crashReports)).map((r) => r.id)).toEqual(["r-new"]);
    expect((await db.select().from(crashGroups)).map((g) => g.id)).toEqual(["mixte"]);
    expect(await storage.read(oldKey!)).toBeNull();
    expect(await storage.read(oldKey2!)).toBeNull();
    expect(await storage.read(freshKey!)).not.toBeNull();
  });

  it("respecte une rétention personnalisée", async () => {
    await addGroup("a");
    await addReport("r1", "a", daysAgo(10));
    expect((await purgeExpiredCrashReports(db, storage, NOW, 7)).reports).toBe(1);
  });

  it("conserve le rapport (et son groupe) si l'archive ne peut pas être supprimée, sans bloquer les autres", async () => {
    await addGroup("a");
    const badKey = await addReport("r-bad", "a", daysAgo(120));
    await addReport("r-ok", "a", daysAgo(120));
    const flaky: MediaStorage = {
      put: storage.put.bind(storage),
      url: storage.url.bind(storage),
      delete: async (k) => {
        if (k === badKey) throw new Error("blob down");
        return storage.delete(k);
      },
    };
    const res = await purgeExpiredCrashReports(db, flaky, NOW, 90);
    expect(res).toMatchObject({ reports: 1, archives: 1, groups: 0, failedArchives: 1 });
    expect((await db.select().from(crashReports)).map((r) => r.id)).toEqual(["r-bad"]);
    // Prochain passage : le store répond, tout est nettoyé.
    expect(await purgeExpiredCrashReports(db, storage, NOW, 90)).toMatchObject({ reports: 1, groups: 1 });
  });

  it("sans store configuré : garde les rapports qui ont une archive, supprime ceux qui n'en ont pas", async () => {
    await addGroup("a");
    await addReport("r-arch", "a", daysAgo(120));
    await addReport("r-meta", "a", daysAgo(120), false);
    const res = await purgeExpiredCrashReports(db, null, NOW, 90);
    expect(res).toMatchObject({ reports: 1, failedArchives: 1, groups: 0 });
  });
});

describe("deleteCrashGroup", () => {
  it("supprime le groupe, ses rapports et archives, et écrit l'audit", async () => {
    await addGroup("a");
    await addGroup("b");
    const k = await addReport("r1", "a", daysAgo(1));
    await addReport("r2", "a", daysAgo(2), false);
    await addReport("r3", "b", daysAgo(1));
    expect(await deleteCrashGroup(db, storage, "a", "u1")).toEqual({ reports: 2, archives: 1 });
    expect((await db.select().from(crashGroups)).map((g) => g.id)).toEqual(["b"]);
    expect(await db.select().from(crashReports).where(eq(crashReports.groupId, "a"))).toHaveLength(0);
    expect(await storage.read(k!)).toBeNull();
    const [a] = await db.select().from(auditLog);
    expect(a).toMatchObject({ userId: "u1", action: "delete_crash_group", target: "crash_group:a", rowCount: 2 });
  });

  it("groupe inconnu : NotFound, aucun audit", async () => {
    await expect(deleteCrashGroup(db, storage, "nope", "u1")).rejects.toThrow();
    expect(await db.select().from(auditLog)).toHaveLength(0);
  });
});
