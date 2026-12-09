// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { crashGroups, crashIngestKeys, crashReports, games, loginAttempts, telemetryDaily } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { LocalStorage } from "@/lib/media/storage";
import { parseCrashContext, CrashXmlError } from "./context";
import { Cr1Error, parseCr1, DEFAULT_CR1_LIMITS, type Cr1Limits } from "./cr1";
import { ingestUnrealCrash, InvalidCrashReport } from "./ingest";
import { findGameByIngestKey, keysMatch, rotateIngestKey } from "./keys";
import { crashCountsByVersion, listCrashGroups, setCrashGroupStatus } from "./queries";
import { computeSignature, normalizeFrame } from "./signature";
import { CRASH_KEY_PATTERN } from "./storage";
import { buildCr1, crashContextXml, defaultStack, sampleCrashArchive } from "./test-archive";
import { POST as crashRoute } from "@/app/api/crash/unreal/[gameSlug]/route";
import { POST as crashPathRoute } from "@/app/api/crash/unreal/[gameSlug]/[key]/route";
import { POST as telemetryRoute } from "@/app/api/v1/games/[slug]/telemetry/route";

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const dir = mkdtempSync(join(tmpdir(), "kalyos-crash-"));
const storage = new LocalStorage(dir, CRASH_KEY_PATTERN);

vi.mock("@/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/client")>()),
  getDb: () => db,
}));
vi.mock("./storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./storage")>()),
  getCrashStorage: () => storage,
}));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const GAME = { id: "g-asc", slug: "ascendrya" };
let key: string;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(games).values({ id: GAME.id, slug: GAME.slug, name: "Ascendrya", pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: new Date() });
  key = await rotateIngestKey(db, GAME.id);
});

describe("parseCr1", () => {
  it("lit une archive valide (dispositions d'en-tête A et B)", () => {
    for (const layout of ["A", "B"] as const) {
      const a = parseCr1(buildCr1([{ name: "CrashContext.runtime-xml", data: "<x/>" }, { name: "a.log", data: "hello" }], { layout }));
      expect(a.files.map((f) => f.name)).toEqual(["CrashContext.runtime-xml", "a.log"]);
      expect(a.files[1]!.data.toString()).toBe("hello");
      expect(a.directoryName).toBe("UE4CC-Windows-0123456789ABCDEF");
    }
  });

  it("refuse un magic invalide", () => {
    const bad = Buffer.concat([Buffer.from("ZIP"), buildCr1([]).subarray(3)]);
    expect(() => parseCr1(bad)).toThrow(expect.objectContaining({ code: "invalid_magic" }));
    expect(() => parseCr1(Buffer.alloc(0))).toThrow(Cr1Error);
  });

  it("refuse une archive tronquée (en-tête, flux zlib, contenu d'un fichier)", () => {
    const ok = sampleCrashArchive();
    for (const cut of [2, 10, 40, ok.length - 10]) {
      expect(() => parseCr1(ok.subarray(0, cut))).toThrow(Cr1Error);
    }
    // Flux valide mais taille d'un fichier annoncée supérieure aux données.
    const body = Buffer.concat([Buffer.from([0, 0, 0, 0]), Buffer.from([2, 0, 0, 0, 97, 0]), Buffer.from([255, 255, 0, 0]), Buffer.from("xx")]);
    const lying = Buffer.concat([buildCr1([]).subarray(0, 3 + 4 + 4 + 31 + 4 + 4 + 35 + 4), deflateSync(body)]);
    expect(() => parseCr1(lying)).toThrow(Cr1Error);
  });

  it("arrête une zip-bomb dès le dépassement, même si l'en-tête ment sur la taille", () => {
    const limits: Cr1Limits = { ...DEFAULT_CR1_LIMITS, maxUncompressed: 1024 * 1024 };
    const bomb = buildCr1([{ name: "big.bin", data: Buffer.alloc(20 * 1024 * 1024) }], { declaredSize: 100 });
    expect(bomb.length).toBeLessThan(100 * 1024);
    expect(() => parseCr1(bomb, limits)).toThrow(expect.objectContaining({ code: "too_large" }));
    // Taille déclarée au-delà de la limite : refus avant toute décompression.
    expect(() => parseCr1(buildCr1([{ name: "a", data: "x" }], { declaredSize: 2 * 1024 * 1024 }), limits)).toThrow(
      expect.objectContaining({ code: "too_large" }),
    );
    // Archive compressée trop grosse.
    expect(() => parseCr1(Buffer.alloc(2048, 1), { ...DEFAULT_CR1_LIMITS, maxCompressed: 1024 })).toThrow(
      expect.objectContaining({ code: "too_large" }),
    );
  });

  it("refuse plus de 32 fichiers", () => {
    const many = Array.from({ length: 33 }, (_, i) => ({ name: `f${i}.log`, data: "x" }));
    expect(() => parseCr1(buildCr1(many))).toThrow(expect.objectContaining({ code: "too_many_files" }));
    expect(parseCr1(buildCr1(many.slice(0, 32))).files).toHaveLength(32);
  });

  it("assainit les noms de fichiers (pas de chemins, pas de ..)", () => {
    const a = parseCr1(
      buildCr1([
        { name: "../../etc/passwd", data: "a" },
        { name: "C:\\Windows\\System32\\evil.dll", data: "b" },
        { name: "..", data: "c" },
        { name: "/abs/olute.log", data: "d" },
        { name: "../../etc/passwd", data: "e" },
      ]),
    );
    const names = a.files.map((f) => f.name);
    expect(names[0]).toBe("passwd");
    expect(names[1]).toBe("evil.dll");
    expect(names[2]).toBe("fichier-2");
    expect(names[3]).toBe("olute.log");
    expect(new Set(names).size).toBe(5);
    for (const n of names) expect(n).toMatch(/^[A-Za-z0-9._ ()+-]+$/);
    for (const n of names) expect(n).not.toMatch(/[\\/]|^\.\./);
  });
});

describe("CrashContext.runtime-xml", () => {
  it("extrait les champs utiles", () => {
    const c = parseCrashContext(crashContextXml({ guid: "UE4CC-Windows-AAAA", errorMessage: "Assertion failed: a &lt; b" }));
    expect(c).toMatchObject({
      gameName: "UE4-KalyosGame",
      buildVersion: "1.2.0",
      crashType: "Crash",
      platform: "Windows",
      crashGuid: "UE4CC-Windows-AAAA",
      errorMessage: "Assertion failed: a < b",
    });
    expect(c.engineVersion).toContain("5.4.2");
    expect(c.callStack).toHaveLength(6);
  });

  it("refuse DTD et entités", () => {
    const evil = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><FGenericCrashContext><RuntimeProperties><ErrorMessage>&xxe;</ErrorMessage></RuntimeProperties></FGenericCrashContext>`;
    expect(() => parseCrashContext(evil)).toThrow(CrashXmlError);
  });

  it("ne développe pas les entités inconnues et gère CDATA et CallStack seul", () => {
    const c = parseCrashContext(
      `<R><ErrorMessage>&xxe; &amp;</ErrorMessage><CallStack><![CDATA[A!f() [x.cpp:1]\nB!g()]]></CallStack><CrashType>Ensure</CrashType></R>`,
    );
    expect(c.errorMessage).toBe("&xxe; &");
    expect(c.callStack).toEqual(["A!f() [x.cpp:1]", "B!g()"]);
    expect(c.crashType).toBe("Ensure");
  });
});

describe("signature", () => {
  it("deux piles aux adresses différentes donnent la même signature", () => {
    const a = computeSignature("Crash", defaultStack("0x00007ff6a1b20000", "1a2b3c"));
    const b = computeSignature("Crash", defaultStack("0x00007ff712340000", "1a2b3c"));
    expect(a.signature).toBe(b.signature);
    const symA = ["UnrealEditor_Core!FFoo::Bar() + 0x1a [D:\\b\\Foo.cpp:123]", "Game!AActor::Tick(float 0x7ff1234) + 12 [Actor.cpp:9]"];
    const symB = ["UnrealEditor_Core!FFoo::Bar() + 0x2f [D:\\b\\Foo.cpp:456]", "Game!AActor::Tick(float 0x1234abc) + 99 [Actor.cpp:10]"];
    expect(computeSignature("Crash", symA).signature).toBe(computeSignature("Crash", symB).signature);
    expect(normalizeFrame(symA[0]!)).toBe("unrealeditor_core!ffoo::bar");
  });

  it("diffère selon le type de crash, une frame parmi les 5 premières, mais pas au-delà", () => {
    const base = defaultStack("0x1", "1a2b3c");
    expect(computeSignature("Crash", base).signature).not.toBe(computeSignature("Ensure", base).signature);
    const changed = [...base];
    changed[2] = "UnrealEditor-Engine 0x1 + ffffff";
    expect(computeSignature("Crash", changed).signature).not.toBe(computeSignature("Crash", base).signature);
    const tail = [...base];
    tail[5] = "Other 0x1 + 1";
    expect(computeSignature("Crash", tail).signature).toBe(computeSignature("Crash", base).signature);
  });
});

const deps = () => ({ db, storage });

describe("ingestion", () => {
  it("classe deux crashs aux adresses différentes dans le même groupe, par version", async () => {
    const a = await ingestUnrealCrash(deps(), { game: GAME, archive: sampleCrashArchive({ guid: "G-1" }), appVersion: "1.2.0" });
    const b = await ingestUnrealCrash(deps(), {
      game: GAME,
      archive: sampleCrashArchive({ guid: "G-2", callStack: defaultStack("0x00007ff700000000", "1a2b3c") }),
      appVersion: "1.3.0",
    });
    expect(a.groupId).toBe(b.groupId);
    const [g] = await listCrashGroups(db);
    expect(g).toMatchObject({ count: 2, status: "nouveau", gameName: "Ascendrya" });
    const versions = await crashCountsByVersion(db, { groupId: a.groupId });
    expect(versions.map((v) => [v.appVersion, v.reports]).sort()).toEqual([["1.2.0", 1], ["1.3.0", 1]]);
    expect(await listCrashGroups(db, { version: "1.3.0" })).toHaveLength(1);
    expect(await listCrashGroups(db, { version: "9.9" })).toHaveLength(0);
    const [r] = await db.select().from(crashReports).where(eq(crashReports.crashGuid, "G-1"));
    expect(r).toMatchObject({ platform: "Windows", appVersion: "1.2.0" });
    expect(r!.storageKey).toMatch(CRASH_KEY_PATTERN);
    expect(await storage.read(r!.storageKey!)).toEqual(sampleCrashArchive({ guid: "G-1" }));
  });

  it("est idempotent sur le CrashGUID", async () => {
    const archive = sampleCrashArchive({ guid: "G-DUP" });
    const a = await ingestUnrealCrash(deps(), { game: GAME, archive, appVersion: "1.2.0" });
    const b = await ingestUnrealCrash(deps(), { game: GAME, archive, appVersion: "1.2.0" });
    expect(b).toMatchObject({ id: a.id, duplicate: true });
    expect(await db.select().from(crashReports)).toHaveLength(1);
    expect((await db.select().from(crashGroups))[0]!.count).toBe(1);
  });

  it("un groupe résolu qui récidive repasse à « nouveau », un groupe ignoré reste ignoré", async () => {
    const a = await ingestUnrealCrash(deps(), { game: GAME, archive: sampleCrashArchive({ guid: "R-1" }), appVersion: "1.2.0" });
    await setCrashGroupStatus(db, a.groupId, "résolu");
    await ingestUnrealCrash(deps(), { game: GAME, archive: sampleCrashArchive({ guid: "R-2" }), appVersion: "1.2.1" });
    expect((await db.select().from(crashGroups))[0]!.status).toBe("nouveau");
    await setCrashGroupStatus(db, a.groupId, "ignoré");
    await ingestUnrealCrash(deps(), { game: GAME, archive: sampleCrashArchive({ guid: "R-3" }), appVersion: "1.2.1" });
    expect((await db.select().from(crashGroups))[0]!.status).toBe("ignoré");
  });

  it("refuse une archive sans contexte ou avec DTD, sans rien stocker", async () => {
    await expect(
      ingestUnrealCrash(deps(), { game: GAME, archive: buildCr1([{ name: "a.log", data: "x" }]), appVersion: null }),
    ).rejects.toBeInstanceOf(InvalidCrashReport);
    const dtd = buildCr1([{ name: "CrashContext.runtime-xml", data: `<!DOCTYPE a [<!ENTITY x "y">]><a/>` }]);
    await expect(ingestUnrealCrash(deps(), { game: GAME, archive: dtd, appVersion: null })).rejects.toBeInstanceOf(InvalidCrashReport);
    expect(await db.select().from(crashReports)).toHaveLength(0);
  });

  it("tombe sur BuildVersion puis « inconnue » sans AppVersion", async () => {
    await ingestUnrealCrash(deps(), { game: GAME, archive: sampleCrashArchive({ guid: "V-1", buildVersion: "7.7.7" }), appVersion: null });
    await ingestUnrealCrash(deps(), { game: GAME, archive: sampleCrashArchive({ guid: "V-2", buildVersion: "" }), appVersion: "bad version!" });
    const v = (await db.select().from(crashReports)).map((r) => r.appVersion).sort();
    expect(v).toEqual(["7.7.7", "inconnue"]);
  });
});

describe("clés d'ingestion", () => {
  it("comparaison à temps constant, rotation qui révoque l'ancienne", async () => {
    expect(keysMatch("a", "a")).toBe(true);
    expect(keysMatch("a", "ab")).toBe(false);
    expect((await findGameByIngestKey(db, GAME.slug, key))?.id).toBe(GAME.id);
    expect(await findGameByIngestKey(db, GAME.slug, "kck_faux")).toBeNull();
    expect(await findGameByIngestKey(db, GAME.slug, null)).toBeNull();
    expect(await findGameByIngestKey(db, "inconnu", key)).toBeNull();
    const next = await rotateIngestKey(db, GAME.id);
    expect(next).not.toBe(key);
    expect(await findGameByIngestKey(db, GAME.slug, key)).toBeNull();
    expect(await db.select().from(crashIngestKeys)).toHaveLength(1);
  });

  it("un jeu sans clé refuse tout, même une clé vide", async () => {
    await db.delete(crashIngestKeys);
    expect(await findGameByIngestKey(db, GAME.slug, "")).toBeNull();
    expect(await findGameByIngestKey(db, GAME.slug, "x")).toBeNull();
  });
});

const post = (url: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, { method: "POST", body, headers });
const ctx = <P extends Record<string, string>>(p: P) => ({ params: Promise.resolve(p) });
const body = (b: Buffer) => new Uint8Array(b);

describe("route POST /api/crash/unreal/{gameSlug}", () => {
  it("accepte avec la clé (query ou chemin, même mal formée par l'ajout d'AppID) et classe le rapport", async () => {
    const q = await crashRoute(post(`/api/crash/unreal/ascendrya?AppVersion=1.2.0&key=${key}&UploadType=crashreports`, body(sampleCrashArchive({ guid: "H-1" }))), ctx({ gameSlug: "ascendrya" }));
    expect(q.status).toBe(200);
    expect(await q.json()).toMatchObject({ duplicate: false });
    const p = await crashPathRoute(post(`/api/crash/unreal/ascendrya/${key}?AppID=x&AppVersion=1.2.1`, body(sampleCrashArchive({ guid: "H-2" }))), ctx({ gameSlug: "ascendrya", key }));
    expect(p.status).toBe(200);
    const broken = await crashRoute(post(`/api/crash/unreal/ascendrya?key=${key}?AppID=x&AppVersion=1.2.2`, body(sampleCrashArchive({ guid: "H-3" }))), ctx({ gameSlug: "ascendrya" }));
    expect(broken.status).toBe(200);
    expect((await db.select().from(crashReports)).map((r) => r.appVersion).sort()).toEqual(["1.2.0", "1.2.1", "1.2.2"]);
  });

  it("401 sans clé ou avec une mauvaise clé, rien d'écrit", async () => {
    for (const q of ["", "?key=kck_mauvaise", `?key=${key}x`]) {
      const res = await crashRoute(post(`/api/crash/unreal/ascendrya${q}`, body(sampleCrashArchive())), ctx({ gameSlug: "ascendrya" }));
      expect(res.status).toBe(401);
    }
    expect((await crashRoute(post(`/api/crash/unreal/inconnu?key=${key}`, body(sampleCrashArchive())), ctx({ gameSlug: "inconnu" }))).status).toBe(401);
    expect(await db.select().from(crashReports)).toHaveLength(0);
  });

  it("400 pour une archive invalide, 413 au-delà de 20 Mo", async () => {
    const bad = await crashRoute(post(`/api/crash/unreal/ascendrya?key=${key}`, body(Buffer.from("pas une archive"))), ctx({ gameSlug: "ascendrya" }));
    expect(bad.status).toBe(400);
    const big = await crashRoute(post(`/api/crash/unreal/ascendrya?key=${key}`, body(Buffer.alloc(20 * 1024 * 1024 + 1))), ctx({ gameSlug: "ascendrya" }));
    expect(big.status).toBe(413);
  });

  it("429 par IP de confiance après 30 requêtes", async () => {
    vi.stubEnv("TRUST_PROXY_HEADER", "x-real-ip");
    try {
      let last = 0;
      for (let i = 0; i < 31; i++) {
        last = (await crashRoute(post(`/api/crash/unreal/ascendrya?key=nope`, body(Buffer.alloc(1)), { "x-real-ip": "203.0.113.9" }), ctx({ gameSlug: "ascendrya" }))).status;
      }
      expect(last).toBe(429);
      expect((await db.select().from(loginAttempts)).some((r) => r.key === "crash-ip:203.0.113.9")).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("télémétrie", () => {
  const send = (events: unknown, q = `?key=${key}`, headers: Record<string, string> = {}) =>
    telemetryRoute(
      post(`/api/v1/games/ascendrya/telemetry${q}`, JSON.stringify({ events }), { "content-type": "application/json", ...headers }),
      ctx({ slug: "ascendrya" }),
    );

  it("agrège par jour, version, plateforme et nom", async () => {
    const ev = { name: "level_start", version: "1.2.0", platform: "Windows", props: { level: 3 } };
    expect((await send([ev, ev, { ...ev, version: "1.3.0" }])).status).toBe(200);
    expect((await send([ev])).status).toBe(200);
    const rows = await db.select().from(telemetryDaily);
    expect(rows.map((r) => [r.version, r.count]).sort()).toEqual([["1.2.0", 3], ["1.3.0", 1]]);
    expect(rows[0]!.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("clé via en-tête ; 401 sans clé ni jeton ; bornes : 50 événements, props 2 Ko, nom invalide", async () => {
    const ev = { name: "e", version: "1" };
    expect((await send([ev], "", { "x-kalyos-key": key })).status).toBe(200);
    expect((await send([ev], "")).status).toBe(401);
    expect((await send([ev], "?key=faux")).status).toBe(401);
    expect((await send(Array(50).fill(ev))).status).toBe(200);
    expect((await send(Array(51).fill(ev))).status).toBe(400);
    expect((await send([])).status).toBe(400);
    expect((await send([{ ...ev, props: { x: "a".repeat(2100) } }])).status).toBe(400);
    expect((await send([{ ...ev, props: { x: "a".repeat(1900) } }])).status).toBe(200);
    expect((await send([{ ...ev, name: "pas valide!" }])).status).toBe(400);
  });

  it("un jeton Bearer invalide n'est pas remplacé par la clé", async () => {
    expect((await send([{ name: "e", version: "1" }], `?key=${key}`, { authorization: "Bearer kly_faux" })).status).toBe(401);
  });
});
