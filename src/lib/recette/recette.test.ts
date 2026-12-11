// @vitest-environment node
// Carte 229 : tests des écarts corrigés lors de la recette (RGPD, rate limiting, logs, en-têtes).
import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core";
import { Table, count, getTableName, is } from "drizzle-orm";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { achievements, games, leaderboards, loginAttempts, subscriptions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { attemptLogin } from "@/lib/auth/login";
import { RATE_LIMIT_RETENTION_MS, purgeStaleRateLimits } from "@/lib/auth/rate-limit";
import { ApiError, withApi } from "@/lib/api/v1";
import { authenticatePlayer, deletePlayerAccount, exportPlayerData, registerPlayer } from "@/lib/players/accounts";
import { createApiToken } from "@/lib/players/tokens";
import { createPlayerSession } from "@/lib/players/sessions";
import { GLOBAL_LIMIT, purgeExpiredSubscriptions, subscribe } from "@/lib/subscriptions/service";
import { securityHeaders } from "../../../next.config";

vi.mock("server-only", () => ({}));
type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));
const headerStore = new Headers();
vi.mock("next/headers", () => ({ headers: async () => headerStore, cookies: async () => ({ set: vi.fn(), get: vi.fn() }) }));

beforeEach(async () => {
  db = await createTestDb();
  for (const k of [...headerStore.keys()]) headerStore.delete(k);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const PW = "un-mot-de-passe-solide";
const validPlayer = { email: "alice@exemple.fr", username: "Alice", password: PW, consent: "on" };

describe("RGPD : export et suppression couvrent toutes les tables liées à un joueur", () => {
  // Table -> clé de l'export JSON qui la couvre. Un nouveau lien vers `players` fait échouer ce test tant qu'on
  // n'a pas ajouté l'export ET la suppression correspondants.
  const COVERED: Record<string, string> = {
    player_sessions: "web_sessions",
    api_tokens: "api_tokens",
    cloud_saves: "cloud_saves",
    player_achievements: "achievements",
    leaderboard_scores: "leaderboard_scores",
    subscriptions: "newsletter_subscriptions",
    player_links: "game_accounts",
    agent_conversations: "agent_conversations",
    onboarding_progress: "onboarding_tours",
    onboarding_seen: "onboarding_seen",
  };

  it("la liste des tables référençant players.id est exactement celle couverte", () => {
    const linked: string[] = [];
    for (const t of Object.values(schema)) {
      if (!is(t, Table)) continue;
      const cfg = getTableConfig(t as SQLiteTable);
      if (cfg.name === "players") continue;
      if (cfg.foreignKeys.some((fk) => getTableName(fk.reference().foreignTable) === "players")) linked.push(cfg.name);
    }
    expect(linked.sort()).toEqual(Object.keys(COVERED).sort());
  });

  it("aucune colonne e-mail en clair hors players, users et subscriptions (abonnements rattachés au compte par player_id)", () => {
    const withEmail: string[] = [];
    for (const t of Object.values(schema)) {
      if (!is(t, Table)) continue;
      const cfg = getTableConfig(t as SQLiteTable);
      if (cfg.columns.some((c) => /e?mail/i.test(c.name))) withEmail.push(cfg.name);
    }
    expect(withEmail.sort()).toEqual(["players", "subscriptions", "users"]);
  });

  it("l'export contient une ligne de chaque table liée, et la suppression les efface toutes", async () => {
    const r = await registerPlayer(db, validPlayer, null);
    if (r.status !== 201) throw new Error("inscription");
    const pid = r.player.id;
    const now = new Date();
    await db.insert(games).values({ id: "g1", slug: "jeu", name: "Jeu", pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: now });
    await db.insert(achievements).values({ id: "a1", gameId: "g1", key: "k", name: "N", createdAt: now });
    await db.insert(leaderboards).values({ id: "l1", gameId: "g1", key: "k", name: "N", order: "desc", createdAt: now });
    await db.insert(schema.cloudSaves).values({ id: "s1", playerId: pid, gameId: "g1", slot: 0, data: "{}", version: 1, checksum: "c", updatedAt: now });
    await db.insert(schema.playerAchievements).values({ id: "pa1", playerId: pid, achievementId: "a1", unlockedAt: now });
    await db.insert(schema.leaderboardScores).values({ id: "ls1", leaderboardId: "l1", playerId: pid, score: 5, updatedAt: now });
    await createApiToken(db, { playerId: pid, gameId: "g1" });
    await createPlayerSession(db, pid);
    await db.insert(subscriptions).values({ id: "sub1", email: validPlayer.email, playerId: pid, gameId: null, consentTextVersion: "v", consentAt: now, confirmTokenHash: "h1", unsubscribeTokenHash: "h2", source: "accueil", createdAt: now });
    await db.insert(schema.playerLinks).values({ playerId: pid, gameSlug: "ascendrya", externalId: "1", createdAt: now });
    await db.insert(schema.agentConversations).values({ id: "ac1", agent: "user", playerId: pid, lang: "fr", createdAt: now, updatedAt: now });
    await db.insert(schema.agentMessages).values({ id: "am1", conversationId: "ac1", role: "user", content: "Bonjour", createdAt: now });
    await db.insert(schema.onboardingProgress).values({ id: "ob1", playerId: pid, tour: "user", status: "completed", startedAt: now, updatedAt: now });
    await db.insert(schema.onboardingSeen).values({ id: "os1", playerId: pid, snapshot: "{}", seenAt: now });

    const data = (await exportPlayerData(db, pid)) as unknown as Record<string, unknown[]>;
    for (const key of Object.values(COVERED)) expect(data[key], key).toHaveLength(1);

    // Compte lié à Ascendrya : le jeu est prévenu d'abord (appel simulé), puis tout est supprimé.
    const deps = {
      fetchImpl: async () => Response.json({ deleted: 1 }),
      env: { ASCENDRYA_INTERNAL_URL: "http://127.0.0.1:8787", IDENTITY_API_SECRET: "s".repeat(40) },
    };
    expect((await deletePlayerAccount(db, pid, PW, new Date(), deps)).status).toBe(204);
    for (const name of Object.keys(COVERED)) {
      const table = Object.values(schema).find((t) => is(t, Table) && getTableName(t as SQLiteTable) === name) as SQLiteTable;
      const [row] = await db.select({ n: count() }).from(table);
      expect(row?.n, name).toBe(0);
    }
  });

  it("la suppression efface aussi le compteur de connexion du joueur (clé dérivée de l'e-mail)", async () => {
    const r = await registerPlayer(db, validPlayer, null);
    if (r.status !== 201) throw new Error("inscription");
    await authenticatePlayer(db, { login: validPlayer.email, password: "faux-faux-faux" }, null);
    const before = (await db.select().from(loginAttempts)).filter((a) => a.key.startsWith("player-login:login:"));
    expect(before).toHaveLength(1);
    await deletePlayerAccount(db, r.player.id, PW);
    expect((await db.select().from(loginAttempts)).filter((a) => a.key.startsWith("player-login:login:"))).toHaveLength(0);
  });
});

describe("RGPD : login_attempts ne garde ni e-mail en clair ni données périmées", () => {
  it("connexions staff et joueur échouées : aucune clé ne contient l'adresse", async () => {
    await attemptLogin(db, { email: "staff@exemple.fr", password: "faux" }, "203.0.113.9");
    await authenticatePlayer(db, { login: "joueur@exemple.fr", password: "faux" }, null);
    const keys = (await db.select().from(loginAttempts)).map((a) => a.key);
    expect(keys.length).toBeGreaterThanOrEqual(3);
    for (const k of keys) expect(k).not.toMatch(/exemple|@/);
  });

  it("purgeStaleRateLimits supprime les lignes de plus de 24 h, garde les récentes", async () => {
    const now = new Date("2026-12-09T12:00:00Z");
    await db.insert(loginAttempts).values([
      { key: "ip:old", count: 3, windowStart: new Date(now.getTime() - RATE_LIMIT_RETENTION_MS - 1000) },
      { key: "ip:new", count: 3, windowStart: new Date(now.getTime() - 60_000) },
    ]);
    expect(await purgeStaleRateLimits(db, now)).toBe(1);
    expect((await db.select().from(loginAttempts)).map((a) => a.key)).toEqual(["ip:new"]);
  });

  it("le cron de purge (purgeExpiredSubscriptions) nettoie aussi les compteurs périmés", async () => {
    const now = new Date("2026-12-09T12:00:00Z");
    await db.insert(loginAttempts).values({ key: "sub-ip:198.51.100.7", count: 1, windowStart: new Date(now.getTime() - 2 * RATE_LIMIT_RETENTION_MS) });
    await purgeExpiredSubscriptions(db, now);
    expect(await db.select().from(loginAttempts)).toHaveLength(0);
  });
});

describe("rate limiting : newsletter sans IP de confiance", () => {
  it("une limite globale borne les envois quand TRUST_PROXY_HEADER est absent", async () => {
    const send = vi.fn(async () => undefined);
    const ctx = { ip: null, mailer: { send }, baseUrl: "https://k.test" };
    for (let i = 0; i < GLOBAL_LIMIT.max; i++) {
      const res = await subscribe(db, { email: `u${i}@exemple.fr`, consent: "on" }, ctx);
      expect(res.status).toBe("ok");
    }
    const blocked = await subscribe(db, { email: "autre@exemple.fr", consent: "on" }, ctx);
    expect(blocked.status).toBe("rate_limited");
    expect(send).toHaveBeenCalledTimes(GLOBAL_LIMIT.max);
    expect(await db.select({ n: count() }).from(subscriptions)).toEqual([{ n: GLOBAL_LIMIT.max }]);
  });
});

describe("logs : aucune donnée personnelle dans les erreurs d'API", () => {
  it("withApi ne journalise que le nom de l'erreur (pas la requête SQL ni ses paramètres)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const handler = withApi(async () => {
      throw new Error("Failed query: insert into players ... params: alice@exemple.fr,$argon2id$hash,kly_secret");
    });
    const res = await handler(new Request("http://x.test"));
    expect(res.status).toBe(500);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).not.toMatch(/alice|argon2id|kly_secret|Failed query/);
    // Une ApiError attendue n'est pas journalisée.
    spy.mockClear();
    await withApi(async () => {
      throw new ApiError(400, "invalid_request", "x");
    })(new Request("http://x.test"));
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("corps de requête borné sur les routes de connexion publiques", () => {
  const big = JSON.stringify({ email: "a@b.fr", password: "x".repeat(10_000) });

  it("POST /api/v1/auth/login : 413 au-delà de 4 Kio", async () => {
    const { POST } = await import("@/app/api/v1/auth/login/route");
    const res = await POST(new Request("http://x.test/api/v1/auth/login", { method: "POST", body: big }));
    expect(res.status).toBe(413);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("payload_too_large");
  });

  it("POST /api/auth/login : 413 au-delà de 4 Kio", async () => {
    headerStore.set("origin", "http://x.test");
    headerStore.set("host", "x.test");
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(new Request("http://x.test/api/auth/login", { method: "POST", body: big }));
    expect(res.status).toBe(413);
  });
});

describe("rate limiting par IP : interactions Discord et webhook GitHub", () => {
  it("POST /api/discord/interactions : 429 au-delà de 120 requêtes par minute et par IP", async () => {
    vi.stubEnv("DISCORD_PUBLIC_KEY", "00".repeat(32));
    vi.stubEnv("TRUST_PROXY_HEADER", "x-real-ip");
    const { POST } = await import("@/app/api/discord/interactions/route");
    const call = () =>
      POST(new Request("http://x.test/api/discord/interactions", { method: "POST", headers: { "x-real-ip": "198.51.100.1" }, body: "{}" }));
    for (let i = 0; i < 120; i++) expect((await call()).status).toBe(401);
    const blocked = await call();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
    // Une autre IP n'est pas touchée.
    const other = await POST(new Request("http://x.test/api/discord/interactions", { method: "POST", headers: { "x-real-ip": "198.51.100.2" }, body: "{}" }));
    expect(other.status).toBe(401);
  });

  it("POST /api/webhooks/github : 429 au-delà de 120 requêtes par minute et par IP", async () => {
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", "s");
    vi.stubEnv("TRUST_PROXY_HEADER", "x-real-ip");
    vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
    const { POST } = await import("@/app/api/webhooks/github/route");
    const call = () =>
      POST(new Request("http://x.test/api/webhooks/github", { method: "POST", headers: { "x-real-ip": "198.51.100.1" }, body: "{}" }));
    for (let i = 0; i < 120; i++) expect((await call()).status).not.toBe(429);
    expect((await call()).status).toBe(429);
  });
});

describe("en-têtes de sécurité", () => {
  it("nosniff, anti-framing, referrer, permissions, HSTS", () => {
    const h = Object.fromEntries(securityHeaders.map((x) => [x.key, x.value]));
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Referrer-Policy"]).toBeTruthy();
    expect(h["Permissions-Policy"]).toContain("camera=()");
    expect(h["Strict-Transport-Security"]).toContain("max-age=");
  });
});
