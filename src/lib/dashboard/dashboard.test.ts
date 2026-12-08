// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiTokens, crashGroups, crashReports, games, playerSessions, players, releases } from "@/db/schema";
import { createTestDb } from "@/db/test-db";

vi.mock("server-only", () => ({}));
const { AscendryaError } = await import("@/lib/ascendrya/client");
const { loadDashboard, loadPreregistrations } = await import("./index");
const { activePlayers, crashesByVersion, lastDays, newPlayersByDay, releaseStatuses, topOpenCrashGroups } = await import("./queries");

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const NOW = new Date("2026-12-10T12:00:00.000Z");
const H = 3600_000;
const D = 24 * H;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

async function addGame(id: string, slug = id) {
  await db.insert(games).values({ id, slug, name: `Jeu ${id}`, pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: NOW });
}
async function addPlayer(id: string, createdAt: Date, deletedAt: Date | null = null) {
  await db.insert(players).values({ id, email: `${id}@t.test`, displayName: id, passwordHash: "x", consentVersion: "v1", consentAt: createdAt, createdAt, deletedAt });
}
async function addToken(id: string, playerId: string, gameId: string, lastUsedAt: Date | null) {
  await db.insert(apiTokens).values({ id, tokenHash: `h-${id}`, playerId, gameId, scope: "play", expiresAt: new Date(NOW.getTime() + D), createdAt: ago(40 * D), lastUsedAt });
}
async function addGroup(id: string, gameId: string, count: number, status: "nouveau" | "résolu" | "ignoré" | "en-cours" = "nouveau") {
  await db.insert(crashGroups).values({ id, gameId, signature: `sig-${id}`, title: `Crash ${id}`, crashType: "t", status, firstSeenAt: ago(D), lastSeenAt: ago(H), count });
}
async function addReport(id: string, groupId: string, gameId: string, appVersion: string, receivedAt: Date) {
  await db.insert(crashReports).values({ id, groupId, gameId, appVersion, platform: "Win64", engineVersion: "5", receivedAt, storageKey: `k-${id}`, archiveSize: 1 });
}

beforeEach(async () => {
  db = await createTestDb();
  await addGame("a", "ascendrya");
  await addGame("b", "autre");
});

describe("joueurs actifs", () => {
  it("fenêtres 1 j / 7 j / 30 j, bornes incluses, activité = jeton ou session, joueurs supprimés exclus", async () => {
    for (const id of ["p1", "p2", "p3", "p4", "p5", "p6"]) await addPlayer(id, ago(60 * D));
    await addToken("t1", "p1", "a", ago(D)); // pile 24 h : inclus dans 1 j
    await addToken("t2", "p2", "a", ago(D + 1)); // juste hors 1 j, dans 7 j
    await addToken("t3", "p3", "b", ago(7 * D)); // pile 7 j
    await addToken("t4", "p4", "a", ago(30 * D + 1)); // hors 30 j
    await addPlayer("p7", ago(60 * D), ago(D));
    await addToken("t7", "p7", "a", ago(H)); // supprimé : exclu
    await db.insert(playerSessions).values({ id: "s5", playerId: "p5", expiresAt: new Date(NOW.getTime() + D), createdAt: ago(2 * H) });
    await addToken("t1b", "p1", "b", ago(2 * D)); // même joueur : compté une fois

    const all = await activePlayers(db, { now: NOW });
    expect(all).toMatchObject({ d1: 2, d7: 4, d30: 4, sessionsIncluded: true });
    expect(all.lastActivityByDay).toHaveLength(30);
    expect(all.lastActivityByDay.reduce((a, b) => a + b.count, 0)).toBe(4);

    const onlyA = await activePlayers(db, { now: NOW, gameId: "a" });
    expect(onlyA).toMatchObject({ d1: 1, d7: 2, d30: 2, sessionsIncluded: false });
  });
});

describe("nouveaux joueurs par jour", () => {
  it("30 jours UTC, zéros inclus, bornes de fenêtre, filtre jeu", async () => {
    const days = lastDays(NOW);
    expect(days[0]).toBe("2026-11-11");
    expect(days[29]).toBe("2026-12-10");
    await addPlayer("n1", new Date("2026-12-10T00:00:00.000Z"));
    await addPlayer("n2", new Date("2026-12-10T09:00:00.000Z"));
    await addPlayer("n3", new Date("2026-11-11T00:00:00.000Z")); // premier jour inclus
    await addPlayer("n4", new Date("2026-11-10T23:59:59.999Z")); // hors fenêtre
    await addPlayer("n5", new Date("2026-12-10T13:00:00.000Z")); // dans le futur
    await addToken("tn1", "n1", "a", null);
    await addToken("tn3", "n3", "b", null);
    const res = await newPlayersByDay(db, { now: NOW });
    expect(res).toHaveLength(30);
    expect(res[0]).toEqual({ day: "2026-11-11", count: 1 });
    expect(res[29]).toEqual({ day: "2026-12-10", count: 2 });
    expect(res.reduce((a, b) => a + b.count, 0)).toBe(3);
    const a = await newPlayersByDay(db, { now: NOW, gameId: "a" });
    expect(a.reduce((x, y) => x + y.count, 0)).toBe(1);
  });
});

describe("crashs", () => {
  it("rapports par version sur 30 jours, filtre jeu ; top 5 des groupes ouverts", async () => {
    await addGroup("g1", "a", 10);
    await addGroup("g2", "a", 50, "résolu");
    await addGroup("g3", "b", 7, "en-cours");
    for (const [i, c] of [8, 6, 5, 4, 3, 2].entries()) await addGroup(`x${i}`, "a", c);
    await addReport("r1", "g1", "a", "1.0.0", ago(D));
    await addReport("r2", "g1", "a", "1.0.0", ago(30 * D)); // pile 30 j : inclus
    await addReport("r3", "g1", "a", "1.1.0", ago(30 * D + 1)); // hors fenêtre
    await addReport("r4", "g1", "a", "1.1.0", ago(H));
    await addReport("r5", "g3", "b", "2.0.0", ago(H));
    const all = await crashesByVersion(db, { now: NOW });
    expect(all.map((r) => [r.gameName, r.appVersion, r.reports])).toEqual([
      ["Jeu a", "1.0.0", 2],
      ["Jeu a", "1.1.0", 1],
      ["Jeu b", "2.0.0", 1],
    ]);
    expect(await crashesByVersion(db, { now: NOW, gameId: "b" })).toHaveLength(1);

    const top = await topOpenCrashGroups(db);
    expect(top.map((g) => g.id)).toEqual(["g1", "x0", "g3", "x1", "x2"]);
    expect((await topOpenCrashGroups(db, { gameId: "b" })).map((g) => g.id)).toEqual(["g3"]);
  });
});

describe("releases", () => {
  it("dernière release par jeu, jeu sans release, filtre", async () => {
    const base = { bodyMarkdown: "", htmlUrl: "https://x", createdAt: NOW };
    await db.insert(releases).values([
      { id: "r1", gameId: "a", githubReleaseId: 1, tag: "v1", name: "v1", publishedAt: ago(10 * D), prerelease: false, ...base },
      { id: "r2", gameId: "a", githubReleaseId: 2, tag: "v2-rc", name: "v2", publishedAt: ago(D), prerelease: true, ...base },
    ]);
    const all = await releaseStatuses(db);
    expect(all.find((r) => r.gameId === "a")).toMatchObject({ tag: "v2-rc", prerelease: true });
    expect(all.find((r) => r.gameId === "b")).toMatchObject({ tag: null, publishedAt: null });
    expect(await releaseStatuses(db, { gameId: "b" })).toHaveLength(1);
  });
});

describe("préinscriptions et isolation des blocs", () => {
  const ok = {
    stats: async () => ({ accounts: 1, active24h: 0, active7d: 0, new7d: 0, preregistrations: 42, preregistrations7d: 5 }),
    preregistrations: async () => ({ total: 42, matching: 42, byLang: { fr: 30, en: 10, unknown: 2 }, items: [] }),
  };
  it("ok, non configuré, erreur, sans objet", async () => {
    expect(await loadPreregistrations(undefined, ok)).toEqual({ state: "ok", total: 42, last7d: 5, byLang: { fr: 30, en: 10, unknown: 2 } });
    const nc = { ...ok, stats: async () => { throw new AscendryaError("not_configured", "x"); } };
    expect(await loadPreregistrations("ascendrya", nc)).toEqual({ state: "not_configured" });
    const down = { ...ok, stats: async () => { throw new AscendryaError("unavailable", "x"); } };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await loadPreregistrations(undefined, down)).toMatchObject({ state: "error" });
    expect(await loadPreregistrations("autre", ok)).toEqual({ state: "not_applicable" });
  });

  it("une source Ascendrya en erreur n'empêche pas les autres blocs ; filtre jeu appliqué", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const down = { ...ok, preregistrations: async () => { throw new Error("boom"); } };
    const d = await loadDashboard(db, { now: NOW, ascendrya: down });
    expect(d.preregistrations.state).toBe("error");
    expect(d.players.ok && d.crashes.ok && d.releases.ok).toBe(true);
    const f = await loadDashboard(db, { now: NOW, gameSlug: "autre", ascendrya: ok });
    expect(f.game?.id).toBe("b");
    expect(f.preregistrations.state).toBe("not_applicable");
    expect(f.releases.ok && f.releases.data).toHaveLength(1);
    expect((await loadDashboard(db, { now: NOW, gameSlug: "inconnu", ascendrya: ok })).game).toBeNull();
  });

  it("une requête en échec isole son bloc", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = Object.create(db) as TestDb;
    broken.select = (() => { throw new Error("db"); }) as unknown as TestDb["select"];
    const d = await loadDashboard(broken, { now: NOW, ascendrya: ok });
    expect(d.players.ok || d.crashes.ok || d.releases.ok).toBe(false);
    expect(d.preregistrations.state).toBe("ok");
  });
});
