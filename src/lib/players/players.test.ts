// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { apiTokens, games, loginAttempts, playerLinks, playerSessions, players, subscriptions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { authenticatePlayer, deletePlayerAccount, exportPlayerData, registerPlayer } from "./accounts";
import { PLAYER_SESSION_DURATION_MS, createPlayerSession, getPlayerBySession, hashToken, revokePlayerSession } from "./sessions";
import {
  API_TOKEN_DURATION_MS,
  createApiToken,
  listLinkedGames,
  revokeApiToken,
  verifyApiToken,
} from "./tokens";
import { CONSENT_VERSION } from "./validation";

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const PW = "un-mot-de-passe-solide";
const valid = { email: "Alice@Exemple.fr", username: "Alice", password: PW, consent: "on" };

vi.mock("@/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/client")>()),
  getDb: () => db,
}));

async function seedGame(slug = "ascendrya", published = true) {
  const id = `g-${slug}`;
  await db.insert(games).values({
    id,
    slug,
    name: slug.toUpperCase(),
    pitch: "p",
    status: "en-cours",
    genre: "g",
    accentColor: "#000000",
    published,
    updatedAt: new Date(),
  });
  return id;
}

async function register(input: Record<string, unknown> = valid) {
  const r = await registerPlayer(db, input, null);
  if (r.status !== 201) throw new Error(`inscription refusée : ${r.status}`);
  return r.player;
}

beforeEach(async () => {
  db = await createTestDb();
});

describe("inscription", () => {
  it("crée le compte : e-mail normalisé, argon2id, consentement daté et versionné", async () => {
    const now = new Date("2026-12-08T10:00:00Z");
    const r = await registerPlayer(db, valid, null, now);
    expect(r.status).toBe(201);
    const [row] = await db.select().from(players);
    expect(row?.email).toBe("alice@exemple.fr");
    expect(row?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(row?.consentVersion).toBe(CONSENT_VERSION);
    expect(row?.consentAt).toEqual(now);
    expect(row?.deletedAt).toBeNull();
  });

  it("refuse sans consentement explicite", async () => {
    for (const consent of [undefined, null, "", "off", false]) {
      const r = await registerPlayer(db, { ...valid, consent }, null);
      expect(r.status).toBe(400);
    }
    expect(await db.select().from(players)).toHaveLength(0);
  });

  it("refuse mot de passe court, e-mail et pseudo invalides", async () => {
    expect((await registerPlayer(db, { ...valid, password: "court" }, null)).status).toBe(400);
    expect((await registerPlayer(db, { ...valid, email: "pas-un-mail" }, null)).status).toBe(400);
    expect((await registerPlayer(db, { ...valid, username: " " }, null)).status).toBe(400);
  });

  it("unicité de l'e-mail insensible à la casse", async () => {
    await register();
    const r = await registerPlayer(db, { ...valid, email: "  ALICE@exemple.FR " }, null);
    expect(r.status).toBe(409);
    expect(await db.select().from(players)).toHaveLength(1);
  });

  it("rate limiting par IP", async () => {
    for (let i = 0; i < 10; i++) await registerPlayer(db, { ...valid, password: "x" }, "1.2.3.4");
    const r = await registerPlayer(db, valid, "1.2.3.4");
    expect(r.status).toBe(429);
    expect((await registerPlayer(db, { ...valid, email: "b@exemple.fr", username: "Bea" }, "5.6.7.8")).status).toBe(201);
  });
});

describe("connexion", () => {
  it("accepte le bon mot de passe (e-mail insensible à la casse), refuse le mauvais", async () => {
    await register();
    expect((await authenticatePlayer(db, { login: "ALICE@exemple.fr", password: PW }, null)).status).toBe(200);
    expect((await authenticatePlayer(db, { login: "alice@exemple.fr", password: "mauvais" }, null)).status).toBe(401);
    expect((await authenticatePlayer(db, { login: "inconnu@exemple.fr", password: PW }, null)).status).toBe(401);
    expect((await authenticatePlayer(db, { login: "x" }, null)).status).toBe(400);
  });

  it("bloque après 5 échecs, avec des clés distinctes du staff", async () => {
    await register();
    for (let i = 0; i < 5; i++) await authenticatePlayer(db, { login: "alice@exemple.fr", password: "mauvais" }, null);
    const r = await authenticatePlayer(db, { login: "alice@exemple.fr", password: PW }, null);
    expect(r.status).toBe(429);
    const keys = (await db.select().from(loginAttempts)).map((a) => a.key);
    expect(keys.every((k) => k.startsWith("player-"))).toBe(true);
  });
});

describe("sessions web", () => {
  it("hash en base, expiration à 7 jours, révocation", async () => {
    const p = await register();
    const now = new Date("2026-12-08T10:00:00Z");
    const { token, expiresAt } = await createPlayerSession(db, p.id, now);
    expect(expiresAt.getTime() - now.getTime()).toBe(PLAYER_SESSION_DURATION_MS);
    const [row] = await db.select().from(playerSessions);
    expect(row?.id).toBe(hashToken(token));
    expect(row?.id).not.toBe(token);
    expect((await getPlayerBySession(db, token, now))?.id).toBe(p.id);
    expect(await getPlayerBySession(db, token, new Date(now.getTime() + PLAYER_SESSION_DURATION_MS + 1))).toBeNull();
    const again = await createPlayerSession(db, p.id);
    await revokePlayerSession(db, again.token);
    expect(await getPlayerBySession(db, again.token)).toBeNull();
    expect(await getPlayerBySession(db, undefined)).toBeNull();
  });
});

describe("jetons d'API", () => {
  it("stocke uniquement le hash SHA-256, expire à 30 jours", async () => {
    const p = await register();
    const gameId = await seedGame();
    const now = new Date("2026-12-08T10:00:00Z");
    const { token, expiresAt } = await createApiToken(db, { playerId: p.id, gameId }, now);
    expect(expiresAt.getTime() - now.getTime()).toBe(API_TOKEN_DURATION_MS);
    const [row] = await db.select().from(apiTokens);
    expect(row?.tokenHash).toBe(hashToken(token));
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(token);

    const ok = await verifyApiToken(db, token, now);
    expect(ok?.player.id).toBe(p.id);
    expect(ok?.game.slug).toBe("ascendrya");
    const [used] = await db.select().from(apiTokens);
    expect(used?.lastUsedAt).toEqual(now);

    expect(await verifyApiToken(db, token, new Date(expiresAt.getTime() - 1))).not.toBeNull();
    expect(await verifyApiToken(db, token, expiresAt)).toBeNull();
    expect(await verifyApiToken(db, "kly_inconnu", now)).toBeNull();
  });

  it("refuse un jeton révoqué, sans toucher aux autres", async () => {
    const p = await register();
    const gameId = await seedGame();
    const a = await createApiToken(db, { playerId: p.id, gameId });
    const b = await createApiToken(db, { playerId: p.id, gameId });
    const va = await verifyApiToken(db, a.token);
    await revokeApiToken(db, va!.token.id);
    expect(await verifyApiToken(db, a.token)).toBeNull();
    expect(await verifyApiToken(db, b.token)).not.toBeNull();
    expect(await listLinkedGames(db, p.id)).toHaveLength(1);
  });

  it("requirePlayerToken : Bearer requis, jeu vérifié, erreurs JSON uniformes", async () => {
    const { requirePlayerToken, withApi, ApiError } = await import("@/lib/api/v1");
    const p = await register();
    const gameId = await seedGame();
    const { token } = await createApiToken(db, { playerId: p.id, gameId });
    const req = (auth?: string) => new Request("http://x/api/v1/me", { headers: auth ? { authorization: auth } : {} });

    expect((await requirePlayerToken(req(`Bearer ${token}`))).player.id).toBe(p.id);
    expect((await requirePlayerToken(req(`bearer ${token}`), "ascendrya")).game.slug).toBe("ascendrya");
    await expect(requirePlayerToken(req())).rejects.toMatchObject({ status: 401, code: "unauthorized" });
    await expect(requirePlayerToken(req(`Basic ${token}`))).rejects.toBeInstanceOf(ApiError);
    await expect(requirePlayerToken(req("Bearer nope"))).rejects.toMatchObject({ status: 401 });
    await expect(requirePlayerToken(req(`Bearer ${token}`), "autre")).rejects.toMatchObject({
      status: 403,
      code: "forbidden_game",
    });

    const res = await withApi((r) => requirePlayerToken(r).then(() => new Response("ok")))(req());
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe('Bearer realm="kalyos"');
    expect(await res.json()).toEqual({ error: { code: "unauthorized", message: expect.any(String) } });
  });
});

describe("export RGPD", () => {
  it("contient toutes les données du joueur, sans secret", async () => {
    const p = await register();
    const other = await registerPlayer(db, { ...valid, email: "bob@exemple.fr", username: "Bob" }, null);
    expect(other.status).toBe(201);
    const gameId = await seedGame();
    const { token } = await createApiToken(db, { playerId: p.id, gameId });
    await createPlayerSession(db, p.id);

    const data = await exportPlayerData(db, p.id);
    expect(data?.player).toMatchObject({
      id: p.id,
      email: "alice@exemple.fr",
      display_name: "Alice",
      consent_version: CONSENT_VERSION,
    });
    expect(data?.web_sessions).toHaveLength(1);
    expect(data?.api_tokens).toHaveLength(1);
    expect(data?.api_tokens[0]?.game).toBe("ascendrya");
    expect(data?.linked_games.map((g) => g.slug)).toEqual(["ascendrya"]);
    const text = JSON.stringify(data);
    expect(text).not.toContain(token);
    expect(text).not.toContain(hashToken(token));
    expect(text).not.toContain("argon2");
    expect(text).not.toContain("bob@exemple.fr");
    expect(await exportPlayerData(db, "inconnu")).toBeNull();
  });
});

describe("suppression du compte", () => {
  it("exige le bon mot de passe", async () => {
    const p = await register();
    expect((await deletePlayerAccount(db, p.id, "mauvais")).status).toBe(401);
    expect((await deletePlayerAccount(db, p.id, "")).status).toBe(400);
    expect(await db.select().from(players)).toHaveLength(1);
  });

  it("supprime les données, révoque les jetons, refuse ensuite la connexion", async () => {
    const p = await register();
    const q = await register({ ...valid, email: "bob@exemple.fr", username: "Bob" });
    const gameId = await seedGame();
    const mine = await createApiToken(db, { playerId: p.id, gameId });
    const theirs = await createApiToken(db, { playerId: q.id, gameId });
    const session = await createPlayerSession(db, p.id);

    expect((await deletePlayerAccount(db, p.id, PW)).status).toBe(204);

    expect(await db.select().from(players).where(eq(players.id, p.id))).toHaveLength(0);
    expect(await verifyApiToken(db, mine.token)).toBeNull();
    expect(await getPlayerBySession(db, session.token)).toBeNull();
    expect(await db.select().from(apiTokens).where(eq(apiTokens.playerId, p.id))).toHaveLength(0);
    expect(await db.select().from(playerSessions).where(eq(playerSessions.playerId, p.id))).toHaveLength(0);
    expect((await authenticatePlayer(db, { login: "alice@exemple.fr", password: PW }, null)).status).toBe(401);
    // Les autres joueurs ne sont pas touchés ; l'e-mail est de nouveau disponible.
    expect(await verifyApiToken(db, theirs.token)).not.toBeNull();
    expect((await registerPlayer(db, valid, null)).status).toBe(201);
  });

  it("un compte marqué supprimé (deleted_at) ne peut ni se connecter ni utiliser de jeton", async () => {
    const p = await register();
    const gameId = await seedGame();
    const { token } = await createApiToken(db, { playerId: p.id, gameId });
    await db.update(players).set({ deletedAt: new Date() }).where(eq(players.id, p.id));
    expect(await verifyApiToken(db, token)).toBeNull();
    expect((await authenticatePlayer(db, { login: "alice@exemple.fr", password: PW }, null)).status).toBe(401);
  });
});

describe("compte unique : pseudo, connexion par pseudo, abonnements rattachés", () => {
  it("le pseudo est obligatoire, unique sans casse, et le nom affiché le reprend", async () => {
    expect((await registerPlayer(db, { ...valid, username: undefined }, null)).status).toBe(400);
    const p = await register();
    expect(p).toMatchObject({ username: "Alice", displayName: "Alice", emailVerifiedAt: null });
    const r = await registerPlayer(db, { ...valid, email: "autre@exemple.fr", username: "ALICE" }, null);
    expect(r).toEqual({ status: 409, field: "username" });
    expect(await registerPlayer(db, { ...valid, username: "Autre" }, null)).toEqual({ status: 409, field: "email" });
  });

  it("connexion par pseudo (sans casse) ou par e-mail", async () => {
    await register();
    expect((await authenticatePlayer(db, { login: "alice", password: PW }, null)).status).toBe(200);
    expect((await authenticatePlayer(db, { login: " ALICE ", password: PW }, null)).status).toBe(200);
    expect((await authenticatePlayer(db, { login: "alice@exemple.fr", password: PW }, null)).status).toBe(200);
    expect((await authenticatePlayer(db, { login: "alicia", password: PW }, null)).status).toBe(401);
  });

  it("l'inscription ne rattache aucun abonnement existant (adresse non vérifiée)", async () => {
    const other = await register({ ...valid, email: "bob@exemple.fr", username: "Bobby" });
    const row = (id: string, email: string, playerId: string | null, gameId: string | null = null) => ({
      id, email, gameId, playerId, consentTextVersion: "v", consentAt: new Date(), confirmTokenHash: `c${id}`, unsubscribeTokenHash: `u${id}`, source: "accueil", createdAt: new Date(),
    });
    const gameId = await seedGame();
    await db.insert(subscriptions).values([
      row("s1", "alice@exemple.fr", null),
      row("s2", "alice@exemple.fr", other.id, gameId),
      row("s3", "carla@exemple.fr", null),
    ]);
    const p = await register();
    const subs = await db.select().from(subscriptions);
    expect(p.id).toBeTruthy();
    expect(subs.find((s) => s.id === "s1")?.playerId).toBeNull();
    expect(subs.find((s) => s.id === "s2")?.playerId).toBe(other.id);
    expect(subs.find((s) => s.id === "s3")?.playerId).toBeNull();
  });

  it("l'export contient le pseudo et les comptes de jeu liés", async () => {
    const p = await register();
    await db.insert(playerLinks).values({ playerId: p.id, gameSlug: "ascendrya", externalId: "42", createdAt: new Date() });
    const data = await exportPlayerData(db, p.id);
    expect(data?.player).toMatchObject({ username: "Alice", email_verified_at: null });
    expect(data?.game_accounts).toEqual([{ game: "ascendrya", external_id: "42", linked_at: expect.any(String) }]);
  });
});

describe("suppression d'un compte lié à Ascendrya", () => {
  const env = { ASCENDRYA_INTERNAL_URL: "http://127.0.0.1:8787/", IDENTITY_API_SECRET: "s".repeat(40) };

  async function linked() {
    const p = await register();
    await db.insert(playerLinks).values({ playerId: p.id, gameSlug: "ascendrya", externalId: "7", createdAt: new Date() });
    return p;
  }

  it("appelle d'abord Ascendrya (secret, corps), puis supprime tout", async () => {
    const p = await linked();
    const fetchImpl = vi.fn(async () => Response.json({ deleted: 1 }));
    expect((await deletePlayerAccount(db, p.id, PW, new Date(), { fetchImpl, env })).status).toBe(204);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8787/api/internal/kalyos/player-deleted");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${env.IDENTITY_API_SECRET}`);
    expect(JSON.parse(init.body as string)).toEqual({ playerId: p.id });
    expect(await db.select().from(players)).toHaveLength(0);
    expect(await db.select().from(playerLinks)).toHaveLength(0);
  });

  it("si Ascendrya échoue (500, injoignable, non configuré), rien n'est supprimé (502)", async () => {
    const p = await linked();
    const failures: [typeof fetch, Record<string, string | undefined>][] = [
      [vi.fn(async () => new Response("erreur", { status: 500 })), env],
      [vi.fn(async () => Response.json({ error: "unauthorized" }, { status: 401 })), env],
      [vi.fn(async () => { throw new TypeError("fetch failed"); }), env],
      [vi.fn(async () => Response.json({ deleted: 1 })), { IDENTITY_API_SECRET: env.IDENTITY_API_SECRET }],
      [vi.fn(async () => Response.json({ deleted: 1 })), { ASCENDRYA_INTERNAL_URL: env.ASCENDRYA_INTERNAL_URL }],
    ];
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const [fetchImpl, e] of failures) {
      expect(await deletePlayerAccount(db, p.id, PW, new Date(), { fetchImpl, env: e })).toEqual({ status: 502, game: "ascendrya" });
    }
    errors.mockRestore();
    expect(await db.select().from(players)).toHaveLength(1);
    expect(await db.select().from(playerLinks)).toHaveLength(1);
    expect((await authenticatePlayer(db, { login: "alice", password: PW }, null)).status).toBe(200);
  });

  it("mauvais mot de passe : Ascendrya n'est pas appelé", async () => {
    const p = await linked();
    const fetchImpl = vi.fn(async () => Response.json({ deleted: 1 }));
    expect((await deletePlayerAccount(db, p.id, "mauvais", new Date(), { fetchImpl, env })).status).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("un compte sans lien n'appelle aucun jeu", async () => {
    const p = await register();
    const fetchImpl = vi.fn(async () => Response.json({ deleted: 0 }));
    expect((await deletePlayerAccount(db, p.id, PW, new Date(), { fetchImpl, env: {} })).status).toBe(204);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
