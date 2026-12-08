// @vitest-environment node
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bugReports, crashGroups, crashReports, games, releases } from "@/db/schema";
import { createTestDb } from "@/db/test-db";

vi.mock("server-only", () => ({}));
const { verifyDiscordSignature } = await import("./signature");
const { handleInteraction, bugLimitKey } = await import("./interactions");
const { announceRelease, releasesWebhookUrl } = await import("./announce");
const { neutralizeMentions, releaseExcerpt } = await import("./text");
const { OrqeaTracker, orqeaConfigFromEnv } = await import("@/lib/orqea/client");
const { DbBugTracker, FallbackTracker } = await import("@/lib/orqea/fallback");
const { createBugTracker } = await import("@/lib/orqea");
const { handleGithubWebhook } = await import("@/lib/github/webhook");
const { signBody } = await import("@/lib/github/signature");
const { default: fixture } = await import("@/lib/github/fixtures/release-published.json");

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const NOW = new Date("2026-12-10T12:00:00.000Z");
const D = 24 * 3600_000;

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubHex = (k: KeyObject) => (k.export({ format: "der", type: "spki" }) as Buffer).subarray(-32).toString("hex");
const PUB = pubHex(publicKey);
const signMsg = (ts: string, body: string, key = privateKey) => sign(null, Buffer.from(ts + body), key).toString("hex");
const ts = (d: Date) => String(Math.floor(d.getTime() / 1000));

describe("signature Ed25519", () => {
  const body = '{"type":1}';
  const t = ts(NOW);
  const base = { publicKeyHex: PUB, timestamp: t, rawBody: body, now: NOW };
  it("accepte une signature valide", () => {
    expect(verifyDiscordSignature({ ...base, signatureHex: signMsg(t, body) })).toBe(true);
  });
  it("refuse une signature d'une autre clé, un corps modifié, des entrées mal formées", () => {
    const other = generateKeyPairSync("ed25519").privateKey;
    expect(verifyDiscordSignature({ ...base, signatureHex: signMsg(t, body, other) })).toBe(false);
    expect(verifyDiscordSignature({ ...base, signatureHex: signMsg(t, body), rawBody: body + " " })).toBe(false);
    expect(verifyDiscordSignature({ ...base, signatureHex: null })).toBe(false);
    expect(verifyDiscordSignature({ ...base, signatureHex: "zz" })).toBe(false);
    expect(verifyDiscordSignature({ ...base, signatureHex: signMsg(t, body), timestamp: null })).toBe(false);
    expect(verifyDiscordSignature({ ...base, signatureHex: signMsg(t, body), publicKeyHex: "abcd" })).toBe(false);
  });
  it("refuse un timestamp de plus de 5 minutes (passé ou futur)", () => {
    const old = ts(new Date(NOW.getTime() - 5 * 60_000 - 1000));
    expect(verifyDiscordSignature({ ...base, timestamp: old, signatureHex: signMsg(old, body) })).toBe(false);
    const future = ts(new Date(NOW.getTime() + 6 * 60_000));
    expect(verifyDiscordSignature({ ...base, timestamp: future, signatureHex: signMsg(future, body) })).toBe(false);
    const ok = ts(new Date(NOW.getTime() - 4 * 60_000));
    expect(verifyDiscordSignature({ ...base, timestamp: ok, signatureHex: signMsg(ok, body) })).toBe(true);
  });
});

async function addGame(id: string, slug: string, name: string, published = true) {
  await db.insert(games).values({ id, slug, name, pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published, updatedAt: NOW });
}
async function addRelease(id: number, gameId: string, tag: string, publishedAt: Date, extra: Partial<typeof releases.$inferInsert> = {}) {
  await db.insert(releases).values({
    id: `r${id}`, gameId, githubReleaseId: id, tag, name: tag, bodyMarkdown: "notes", htmlUrl: `https://github.com/o/r/releases/tag/${tag}`,
    publishedAt, prerelease: false, createdAt: publishedAt, announcedAt: null, ...extra,
  });
}

const noopTracker = { createBug: vi.fn() };
const cmd = (name: string, options: Record<string, string> = {}, user = { id: "u1", username: "alice" }) => ({
  type: 2,
  data: { name, options: Object.entries(options).map(([n, value]) => ({ name: n, type: 3, value })) },
  member: { user },
});
const run = (body: unknown, tracker: { createBug: (...a: never[]) => unknown } = noopTracker) =>
  handleInteraction({ db, body, tracker: tracker as never, now: NOW });

beforeEach(async () => {
  db = await createTestDb();
  noopTracker.createBug.mockReset();
  await addGame("a", "ascendrya", "Ascendrya");
  await addGame("b", "autre", "Autre jeu");
  await addGame("h", "cache", "Caché", false);
});

describe("interactions", () => {
  it("répond au PING par un PONG", async () => {
    expect(await run({ type: 1 })).toEqual({ type: 1 });
  });

  it("/release : dernière release stable, sans prerelease ni jeu non publié", async () => {
    await addRelease(1, "a", "v1.0.0", new Date(NOW.getTime() - 5 * D));
    await addRelease(2, "a", "v1.1.0", new Date(NOW.getTime() - 2 * D));
    await addRelease(3, "a", "v2.0.0-beta", new Date(NOW.getTime() - D), { prerelease: true });
    await addRelease(4, "h", "v9.9.9", new Date(NOW.getTime() - 1000));
    const r = await run(cmd("release", { jeu: "ascendrya" }));
    const embed = (r.data!.embeds as { title: string; url: string }[])[0]!;
    expect(embed.title).toBe("Ascendrya v1.1.0");
    expect(embed.url).toBe("https://github.com/o/r/releases/tag/v1.1.0");
    expect(r.data!.allowed_mentions).toEqual({ parse: [] });
    const all = await run(cmd("release"));
    expect((all.data!.embeds as { title: string }[])[0]!.title).toBe("Ascendrya v1.1.0");
    expect(JSON.stringify(await run(cmd("release", { jeu: "cache" })))).toContain("Jeu introuvable");
    expect(JSON.stringify(await run(cmd("release", { jeu: "autre" })))).toContain("Aucune release");
  });

  it("/stats : agrégats sans donnée personnelle", async () => {
    await addRelease(1, "a", "v1.0.0", new Date(NOW.getTime() - 2 * D));
    await db.insert(crashGroups).values({ id: "g1", gameId: "a", signature: "s", title: "t", crashType: "c", status: "nouveau", firstSeenAt: NOW, lastSeenAt: NOW, count: 2 });
    for (const [id, ago] of [["c1", D], ["c2", 6 * D], ["c3", 8 * D]] as const) {
      await db.insert(crashReports).values({ id, groupId: "g1", gameId: "a", appVersion: "1.0", platform: "Win64", engineVersion: "5", receivedAt: new Date(NOW.getTime() - ago), storageKey: `k${id}`, archiveSize: 1 });
    }
    const r = await run(cmd("stats", { jeu: "ascendrya" }));
    const embed = (r.data!.embeds as { fields: { name: string; value: string }[] }[])[0]!;
    const f = Object.fromEntries(embed.fields.map((x) => [x.name, x.value]));
    expect(f["Crashs 7 j"]).toBe("2");
    expect(f["Joueurs actifs 24 h"]).toBe("0");
    expect(f["Dernière release"]).toContain("Ascendrya v1.0.0");
    expect(JSON.stringify(r)).not.toMatch(/@.*\.(test|com)/);
    expect(JSON.stringify(await run(cmd("stats")))).toContain("tous les jeux");
    expect(JSON.stringify(await run(cmd("stats", { jeu: "nope" })))).toContain("Jeu introuvable");
  });

  it("autocomplétion : jeux publiés filtrés", async () => {
    const body = (v: string) => ({ type: 4, data: { name: "stats", options: [{ name: "jeu", type: 3, value: v, focused: true }] } });
    const all = await run(body(""));
    expect(all.type).toBe(8);
    expect(all.data!.choices).toEqual([
      { name: "Ascendrya", value: "ascendrya" },
      { name: "Autre jeu", value: "autre" },
    ]);
    expect((await run(body("asc"))).data!.choices).toEqual([{ name: "Ascendrya", value: "ascendrya" }]);
  });

  it("/bug : appelle le tracker, réponse éphémère avec lien, pseudo seulement", async () => {
    noopTracker.createBug.mockResolvedValue({ backend: "orqea", id: "42", url: "https://orqea.test/c/42" });
    const r = await run(cmd("bug", { titre: "Crash @everyone", description: "ça plante <@123>", jeu: "ascendrya", version: "1.2" }, { id: "u1", username: "alice" }));
    expect(r.data!.flags).toBe(64);
    expect(r.data!.content).toContain("https://orqea.test/c/42");
    expect(r.data!.allowed_mentions).toEqual({ parse: [] });
    expect(noopTracker.createBug).toHaveBeenCalledWith(expect.objectContaining({ gameName: "Ascendrya", author: "alice", version: "1.2" }));
  });

  it("/bug : bornes, jeu inconnu, rate limit 5/heure par utilisateur", async () => {
    noopTracker.createBug.mockResolvedValue({ backend: "database", id: "abc" });
    const ok = { titre: "t", description: "d", jeu: "ascendrya" };
    expect(JSON.stringify(await run(cmd("bug", { ...ok, titre: "x".repeat(101) })))).toContain("100");
    expect(JSON.stringify(await run(cmd("bug", { ...ok, description: "x".repeat(2001) })))).toContain("2000");
    expect(JSON.stringify(await run(cmd("bug", { ...ok, jeu: "cache" })))).toContain("Jeu introuvable");
    expect(noopTracker.createBug).not.toHaveBeenCalled();
    for (let n = 0; n < 5; n++) expect(JSON.stringify(await run(cmd("bug", ok)))).toContain("Merci");
    expect(JSON.stringify(await run(cmd("bug", ok)))).toContain("Trop de signalements");
    expect(noopTracker.createBug).toHaveBeenCalledTimes(5);
    // Un autre utilisateur n'est pas bloqué.
    expect(JSON.stringify(await run(cmd("bug", ok, { id: "u2", username: "bob" })))).toContain("Merci");
    expect(bugLimitKey("u1")).toBe("discord-bug:u1");
  });

  it("entrées invalides ou inconnues", async () => {
    expect((await run("nimporte")).type).toBe(4);
    expect(JSON.stringify(await run(cmd("zzz")))).toContain("Commande inconnue");
    expect(JSON.stringify(await run({ type: 99 }))).toContain("non prise en charge");
  });
});

describe("neutralisation des mentions", () => {
  it("casse @everyone, @here, <@id>, <@&role>", () => {
    for (const s of ["@everyone", "@here", "<@123>", "<@!123>", "<@&456>", "<#789>"]) {
      const out = neutralizeMentions(s);
      expect(out).not.toContain("@everyone");
      expect(out).not.toContain("@here");
      expect(out).not.toMatch(/<@[!&]?\d/);
      expect(out).not.toMatch(/<#\d/);
    }
  });
  it("l'extrait de release est borné à 1000 caractères", () => {
    const out = releaseExcerpt("a".repeat(5000) + "@everyone");
    expect(Array.from(out).length).toBeLessThanOrEqual(1000);
    expect(releaseExcerpt("salut @everyone")).not.toContain("@everyone");
  });
});

describe("annonce des releases", () => {
  const URL_OK = "https://discord.com/api/webhooks/123456/abc-DEF_ghi";
  it("valide l'URL du webhook", () => {
    expect(releasesWebhookUrl({ DISCORD_RELEASES_WEBHOOK_URL: URL_OK } as never)).toBe(URL_OK);
    expect(releasesWebhookUrl({ DISCORD_RELEASES_WEBHOOK_URL: "https://evil.test/api/webhooks/1/a" } as never)).toBeNull();
    expect(releasesWebhookUrl({ DISCORD_RELEASES_WEBHOOK_URL: "http://discord.com/api/webhooks/1/a" } as never)).toBeNull();
    expect(releasesWebhookUrl({} as never)).toBeNull();
  });

  it("annonce une fois (idempotent), embed neutralisé, sans mention", async () => {
    await addRelease(1, "a", "v1.0.0", NOW, { bodyMarkdown: "Nouveautés @everyone " + "x".repeat(3000) });
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await announceRelease({ db, githubReleaseId: 1, webhookUrl: URL_OK, fetchImpl: f as never, now: NOW })).toBe(true);
    expect(await announceRelease({ db, githubReleaseId: 1, webhookUrl: URL_OK, fetchImpl: f as never })).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(URL_OK);
    const payload = JSON.parse(init.body as string);
    expect(payload.allowed_mentions).toEqual({ parse: [] });
    expect(payload.embeds[0].title).toBe("Ascendrya v1.0.0");
    expect(Array.from(payload.embeds[0].description as string).length).toBeLessThanOrEqual(1000);
    expect(payload.embeds[0].description).not.toContain("@everyone");
  });

  it("n'annonce ni prerelease ni sans webhook ; échec loggé et réessayable", async () => {
    await addRelease(1, "a", "v1.0.0-rc", NOW, { prerelease: true });
    await addRelease(2, "a", "v1.0.0", NOW);
    const f = vi.fn(async () => new Response("no", { status: 500 }));
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await announceRelease({ db, githubReleaseId: 1, webhookUrl: URL_OK, fetchImpl: f as never })).toBe(false);
    expect(await announceRelease({ db, githubReleaseId: 2, webhookUrl: null, fetchImpl: f as never })).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(await announceRelease({ db, githubReleaseId: 2, webhookUrl: URL_OK, fetchImpl: f as never })).toBe(false);
    expect(spy).toHaveBeenCalled();
    const ok = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await announceRelease({ db, githubReleaseId: 2, webhookUrl: URL_OK, fetchImpl: ok as never })).toBe(true);
    spy.mockRestore();
  });

  it("webhook GitHub : annonce à la publication, jamais sur 'edited', et n'échoue pas si l'annonce échoue", async () => {
    await db.update(games).set({ githubRepo: "ErwannL/idleproject" });
    const body = (action: string) => JSON.stringify({ ...fixture, action });
    const call = (action: string, announce: (id: number) => Promise<unknown>) =>
      handleGithubWebhook({ db, secret: "s", rawBody: body(action), signature: signBody("s", body(action)), event: "release", announce });
    const announce = vi.fn(async () => true);
    expect((await call("edited", announce)).status).toBe(200);
    expect(announce).not.toHaveBeenCalled();
    expect((await call("published", announce)).status).toBe(200);
    expect(announce).toHaveBeenCalledTimes(1);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await call("published", async () => {
      throw new Error("boom");
    });
    expect(res.status).toBe(200);
    spy.mockRestore();
  });
});

describe("suivi des bugs", () => {
  const input = { title: "Plante", description: "détails", gameName: "Ascendrya", gameId: "a", author: "alice", version: "1.2" };

  it("Orqea : titre, description, Bearer, list_id ; pas de jeton dans l'erreur", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: 7, url: "https://orqea.test/c/7" }), { status: 201 }));
    const t = new OrqeaTracker({ apiUrl: "https://orqea.test/", token: "SECRET-TOKEN", listId: "L1", path: "/api/cards", fetchImpl: f as never });
    expect(await t.createBug(input)).toEqual({ backend: "orqea", id: "7", url: "https://orqea.test/c/7" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://orqea.test/api/cards");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer SECRET-TOKEN");
    const sent = JSON.parse(init.body as string);
    expect(sent.list_id).toBe("L1");
    expect(sent.title).toBe("[Bug][Ascendrya] Plante");
    expect(sent.description).toContain("alice");
    expect(sent.description).toContain("1.2");
    const bad = new OrqeaTracker({ apiUrl: "https://orqea.test", token: "SECRET-TOKEN", listId: "L1", fetchImpl: (async () => new Response("x", { status: 500 })) as never });
    await expect(bad.createBug(input)).rejects.toThrow(/500/);
    await expect(bad.createBug(input)).rejects.not.toThrow(/SECRET/);
  });

  it("config depuis l'environnement (chemin configurable, défaut /api/cards)", () => {
    expect(orqeaConfigFromEnv({} as never)).toBeNull();
    const env = { ORQEA_API_URL: "https://o.test", ORQEA_API_TOKEN: "t", ORQEA_BUG_LIST_ID: "l" } as never;
    expect(orqeaConfigFromEnv(env)?.path).toBe("/api/cards");
    expect(orqeaConfigFromEnv({ ...(env as object), ORQEA_CREATE_CARD_PATH: "/v2/cards" } as never)?.path).toBe("/v2/cards");
  });

  it("repli en base quand Orqea échoue, et base seule sans configuration", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing = { createBug: async () => { throw new Error("down"); } };
    const r = await new FallbackTracker(failing, new DbBugTracker(db, () => NOW)).createBug(input);
    expect(r.backend).toBe("database");
    spy.mockRestore();
    const r2 = await createBugTracker(db, {} as never).createBug({ ...input, title: "Autre" });
    expect(r2.backend).toBe("database");
    const rows = await db.select().from(bugReports);
    expect(rows.map((x) => x.title).sort()).toEqual(["Autre", "Plante"]);
    expect(rows[0]!.author).toBe("alice");
  });
});
