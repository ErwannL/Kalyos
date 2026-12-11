// @vitest-environment node
import { randomBytes, scrypt } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { games, loginAttempts, playerLinks, players, subscriptions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { registerPlayer } from "@/lib/players/accounts";
import { checkIdentityAuth } from "./http";
import { parseGameDate } from "./service";

let db: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));

const verify = await import("@/app/api/internal/identity/verify/route");
const register = await import("@/app/api/internal/identity/register/route");
const link = await import("@/app/api/internal/identity/link/route");
const unlink = await import("@/app/api/internal/identity/unlink/route");
const rename = await import("@/app/api/internal/identity/rename/route");
const importRoute = await import("@/app/api/internal/identity/import/route");

const SECRET = "s".repeat(40);
const PW = "mot-de-passe-du-jeu";

const req = (path: string, body: unknown, auth: string | null = `Bearer ${SECRET}`) =>
  new Request(`http://127.0.0.1:3100/api/internal/identity/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function call(route: { POST: (r: Request) => Promise<Response> }, path: string, body: unknown, auth?: string | null) {
  const res = await route.POST(req(path, body, auth === undefined ? `Bearer ${SECRET}` : auth));
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : null, res };
}

function ascendryaHash(password: string): Promise<string> {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) =>
      err ? reject(err) : resolve(`scrypt$16384$${salt.toString("base64")}$${key.toString("base64")}`),
    ),
  );
}

async function gameRegister(username: string, externalId: string | number = 1) {
  const r = await call(register, "register", { username, password: PW, game: "ascendrya", externalId });
  expect(r.status).toBe(201);
  return r.body as { playerId: string; username: string };
}

async function seedGame(slug = "ascendrya") {
  await db.insert(games).values({ id: `g-${slug}`, slug, name: slug, pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: new Date() });
  return `g-${slug}`;
}

beforeEach(async () => {
  db = await createTestDb();
  vi.unstubAllEnvs();
  vi.stubEnv("IDENTITY_API_SECRET", SECRET);
});

describe("secret partagé", () => {
  const routes = [
    [verify, "verify"],
    [register, "register"],
    [link, "link"],
    [unlink, "unlink"],
    [rename, "rename"],
    [importRoute, "import"],
  ] as const;

  it("503 not_configured si le secret est absent ou trop court, sur chaque route", async () => {
    for (const value of ["", "court"]) {
      vi.stubEnv("IDENTITY_API_SECRET", value);
      for (const [route, path] of routes) {
        const r = await call(route, path, {});
        expect(r.status, path).toBe(503);
        expect(r.body).toEqual({ error: "not_configured" });
      }
    }
  });

  it("401 unauthorized si le secret est absent ou faux, sur chaque route", async () => {
    for (const [route, path] of routes) {
      for (const auth of [null, `Bearer ${SECRET}x`, SECRET, `Basic ${SECRET}`, "Bearer "]) {
        const r = await call(route, path, {}, auth);
        expect(r.status, `${path} ${auth}`).toBe(401);
        expect(r.body).toEqual({ error: "unauthorized" });
      }
    }
  });

  it("comparaison par empreinte (longueurs différentes sans erreur)", () => {
    expect(checkIdentityAuth(`Bearer ${SECRET}`, SECRET)).toBe(200);
    expect(checkIdentityAuth("Bearer x", SECRET)).toBe(401);
    expect(checkIdentityAuth(null, SECRET)).toBe(401);
    expect(checkIdentityAuth(`Bearer ${SECRET}`, "")).toBe(503);
  });

  it("400 sur un corps non JSON, 413 au-delà de la limite", async () => {
    expect((await call(verify, "verify", "{pas du json")).status).toBe(400);
    const big = await call(verify, "verify", { login: "x", password: "y".repeat(10_000), game: "ascendrya" });
    expect(big.status).toBe(413);
    expect(big.body).toEqual({ error: "payload_too_large" });
  });
});

describe("register", () => {
  it("201 : joueur sans e-mail, consentement du jeu, lien créé, mot de passe en argon2id", async () => {
    const r = await call(register, "register", { username: "Aelin", password: PW, game: "ascendrya", externalId: 42 });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ playerId: expect.any(String), username: "Aelin" });
    const [p] = await db.select().from(players);
    expect(p).toMatchObject({ email: null, emailVerifiedAt: null, username: "Aelin", displayName: "Aelin", consentVersion: "jeu:ascendrya" });
    expect(p?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(await db.select().from(playerLinks)).toEqual([
      expect.objectContaining({ playerId: p!.id, gameSlug: "ascendrya", externalId: "42" }),
    ]);
    expect(JSON.stringify(r.body)).not.toContain(PW);
  });

  it("409 username_taken (sans casse), rien n'est créé", async () => {
    await gameRegister("Aelin", 1);
    const r = await call(register, "register", { username: "aELIN", password: PW, game: "ascendrya", externalId: 2 });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "username_taken" });
    expect(await db.select().from(players)).toHaveLength(1);
    expect(await db.select().from(playerLinks)).toHaveLength(1);
  });

  it("409 already_linked si l'identifiant du jeu est déjà lié", async () => {
    await gameRegister("Aelin", 7);
    const r = await call(register, "register", { username: "Autre", password: PW, game: "ascendrya", externalId: "7" });
    expect(r).toMatchObject({ status: 409, body: { error: "already_linked" } });
    expect(await db.select().from(players)).toHaveLength(1);
  });

  it("400 invalid : pseudo hors règle ou réservé, mot de passe trop court, champ manquant", async () => {
    for (const body of [
      { username: "ab", password: PW, game: "ascendrya", externalId: 1 },
      { username: "avec espace", password: PW, game: "ascendrya", externalId: 1 },
      { username: "joueur123456", password: PW, game: "ascendrya", externalId: 1 },
      { username: "Aelin", password: "court", game: "ascendrya", externalId: 1 },
      { username: "Aelin", password: PW, game: "Ascendrya!", externalId: 1 },
      { username: "Aelin", password: PW, game: "ascendrya" },
    ]) {
      const r = await call(register, "register", body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body).toMatchObject({ error: "invalid", message: expect.any(String) });
    }
    expect(await db.select().from(players)).toHaveLength(0);
  });
});

describe("verify", () => {
  it("200 par pseudo (sans casse) ou par e-mail ; jamais de hash dans la réponse", async () => {
    const { playerId } = await gameRegister("Aelin");
    const byName = await call(verify, "verify", { login: "AELIN", password: PW, game: "ascendrya" });
    expect(byName).toMatchObject({ status: 200, body: { playerId, username: "Aelin", email: null, emailVerified: false } });
    expect(JSON.stringify(byName.body)).not.toMatch(/argon|scrypt/);

    const web = await registerPlayer(db, { email: "Bob@Exemple.fr", username: "Bobby", password: "un-mot-de-passe-solide", consent: "on" }, null);
    expect(web.status).toBe(201);
    const byMail = await call(verify, "verify", { login: "bob@exemple.FR", password: "un-mot-de-passe-solide", game: "ascendrya" });
    expect(byMail).toMatchObject({ status: 200, body: { username: "Bobby", email: "bob@exemple.fr", emailVerified: false } });
  });

  it("401 invalid_credentials : mauvais mot de passe, inconnu, joueur supprimé", async () => {
    const { playerId } = await gameRegister("Aelin");
    expect(await call(verify, "verify", { login: "Aelin", password: "faux-faux", game: "ascendrya" })).toMatchObject({
      status: 401,
      body: { error: "invalid_credentials" },
    });
    expect((await call(verify, "verify", { login: "Inconnu", password: PW, game: "ascendrya" })).status).toBe(401);
    await db.update(players).set({ deletedAt: new Date() }).where(eq(players.id, playerId));
    expect((await call(verify, "verify", { login: "Aelin", password: PW, game: "ascendrya" })).status).toBe(401);
  });

  it("429 rate_limited après 5 échecs pour cet identifiant (login_attempts), avec retryAfter", async () => {
    await gameRegister("Aelin");
    for (let i = 0; i < 5; i++) await call(verify, "verify", { login: "aelin", password: "faux-faux", game: "ascendrya" });
    const r = await call(verify, "verify", { login: "Aelin", password: PW, game: "ascendrya" });
    expect(r.status).toBe(429);
    expect(r.body).toEqual({ error: "rate_limited", retryAfter: expect.any(Number) });
    expect(r.res.headers.get("retry-after")).toBe(String(r.body!.retryAfter));
    const keys = (await db.select().from(loginAttempts)).map((a) => a.key);
    expect(keys.every((k) => k.startsWith("player-login:login:") && !/aelin/i.test(k))).toBe(true);
    // Un autre identifiant n'est pas bloqué.
    await gameRegister("Rowan", 2);
    expect((await call(verify, "verify", { login: "Rowan", password: PW, game: "ascendrya" })).status).toBe(200);
  });

  it("accepte un hash scrypt importé et le remplace par argon2id après succès", async () => {
    const hash = await ascendryaHash("ancien-mot-de-passe");
    const imp = await call(importRoute, "import", { game: "ascendrya", accounts: [{ externalId: 5, username: "Ancien", passwordHash: hash, createdAt: 1_700_000_000_000 }] });
    expect(imp.status).toBe(200);
    expect((await call(verify, "verify", { login: "ancien", password: "mauvais", game: "ascendrya" })).status).toBe(401);
    expect((await db.select().from(players))[0]?.passwordHash).toBe(hash);
    expect((await call(verify, "verify", { login: "ancien", password: "ancien-mot-de-passe", game: "ascendrya" })).status).toBe(200);
    const [p] = await db.select().from(players);
    expect(p?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect((await call(verify, "verify", { login: "Ancien", password: "ancien-mot-de-passe", game: "ascendrya" })).status).toBe(200);
  });

  it("400 invalid si un champ manque", async () => {
    expect((await call(verify, "verify", { login: "Aelin", game: "ascendrya" })).status).toBe(400);
  });
});

describe("link / unlink", () => {
  it("204 idempotent, 404 joueur inconnu, 409 si lié à un autre joueur ou autre compte dans ce jeu", async () => {
    const web = await registerPlayer(db, { email: "c@exemple.fr", username: "Cyra", password: "un-mot-de-passe-solide", consent: "on" }, null);
    if (web.status !== 201) throw new Error("inscription");
    const id = web.player.id;
    expect((await call(link, "link", { playerId: id, game: "ascendrya", externalId: 9 })).status).toBe(204);
    expect((await call(link, "link", { playerId: id, game: "ascendrya", externalId: "9" })).status).toBe(204);
    expect(await db.select().from(playerLinks)).toHaveLength(1);

    expect(await call(link, "link", { playerId: "inconnu", game: "ascendrya", externalId: 10 })).toMatchObject({ status: 404, body: { error: "not_found" } });
    const other = await gameRegister("Dorian", 11);
    expect(await call(link, "link", { playerId: other.playerId, game: "ascendrya", externalId: 9 })).toMatchObject({ status: 409, body: { error: "already_linked" } });
    // Le joueur a déjà un compte Ascendrya (9) : un second identifiant n'écrase rien.
    expect((await call(link, "link", { playerId: id, game: "ascendrya", externalId: 12 })).status).toBe(409);
    // Autre jeu : permis.
    expect((await call(link, "link", { playerId: id, game: "projet-5", externalId: 9 })).status).toBe(204);
    expect((await call(link, "link", { playerId: id, game: "ascendrya" })).status).toBe(400);

    expect((await call(unlink, "unlink", { playerId: id, game: "ascendrya" })).status).toBe(204);
    expect((await call(unlink, "unlink", { playerId: id, game: "ascendrya" })).status).toBe(204);
    expect((await call(unlink, "unlink", { playerId: "inconnu", game: "ascendrya" })).status).toBe(204);
    expect((await db.select().from(playerLinks)).map((l) => [l.gameSlug, l.externalId]).sort()).toEqual([
      ["ascendrya", "11"],
      ["projet-5", "9"],
    ]);
    expect((await call(unlink, "unlink", { game: "ascendrya" })).status).toBe(400);
    // Le compte Kalyos reste.
    expect(await db.select().from(players).where(eq(players.id, id))).toHaveLength(1);
  });
});

describe("rename", () => {
  it("200, unicité sans casse, casse de son propre pseudo modifiable, 404, 400", async () => {
    const a = await gameRegister("Aelin", 1);
    await gameRegister("Rowan", 2);
    expect(await call(rename, "rename", { playerId: a.playerId, username: "Celaena" })).toEqual(
      expect.objectContaining({ status: 200, body: { username: "Celaena" } }),
    );
    const [p] = await db.select().from(players).where(eq(players.id, a.playerId));
    expect(p).toMatchObject({ username: "Celaena", displayName: "Celaena" });
    expect(await call(rename, "rename", { playerId: a.playerId, username: "ROWAN" })).toMatchObject({ status: 409, body: { error: "username_taken" } });
    expect((await call(rename, "rename", { playerId: a.playerId, username: "CELAENA" })).status).toBe(200);
    expect((await call(rename, "rename", { playerId: "inconnu", username: "Libre" })).status).toBe(404);
    expect((await call(rename, "rename", { playerId: a.playerId, username: "x" })).status).toBe(400);
    // L'ancien pseudo est libéré.
    expect((await call(register, "register", { username: "Aelin", password: PW, game: "ascendrya", externalId: 3 })).status).toBe(201);
  });

  it("ne remplace pas un nom affiché choisi à part", async () => {
    const a = await gameRegister("Aelin", 1);
    await db.update(players).set({ displayName: "Reine d'Ilium" }).where(eq(players.id, a.playerId));
    await call(rename, "rename", { playerId: a.playerId, username: "Celaena" });
    expect((await db.select().from(players))[0]?.displayName).toBe("Reine d'Ilium");
  });
});

describe("import", () => {
  it("crée, lie, ignore les conflits, sans rien écraser ; idempotent", async () => {
    await seedGame();
    const hash = await ascendryaHash("pw-ascendrya");
    // Un joueur web non lié a déjà le pseudo « Pris » ; une adresse préinscrite a déjà un compte.
    const web = await registerPlayer(db, { email: "deja@exemple.fr", username: "Pris", password: "un-mot-de-passe-solide", consent: "on" }, null);
    if (web.status !== 201) throw new Error("inscription");
    const webHashBefore = (await db.select().from(players).where(eq(players.id, web.player.id)))[0]!.passwordHash;

    const body = {
      game: "ascendrya",
      accounts: [
        { externalId: 1, username: "Neuf", passwordHash: hash, createdAt: "2026-10-01T10:00:00.000Z", lastSeenAt: 1_765_000_000_000 },
        { externalId: 2, username: "pris", passwordHash: hash, createdAt: 1_760_000_000_000, lastSeenAt: null },
        { externalId: 3, username: "joueur000123", passwordHash: hash },
        { externalId: 4, username: "SansHash", passwordHash: "" },
      ],
      preregistrations: [
        { email: "Fan@Exemple.fr", consentVersion: "v2", consentAt: 1_760_000_000_000, confirmedAt: 1_760_000_100_000, lang: "fr" },
        { email: "deja@exemple.fr", consentVersion: "v2", consentAt: "2026-09-01T00:00:00.000Z", confirmedAt: null, lang: "en" },
        { email: "pas-un-mail", consentVersion: "v2", consentAt: 1_760_000_000_000, confirmedAt: null, lang: "fr" },
      ],
    };
    const r = await call(importRoute, "import", body);
    expect(r.status).toBe(200);
    const accounts = r.body!.accounts as { externalId: string; playerId: string | null; status: string; reason?: string }[];
    expect(accounts.map((a) => [a.externalId, a.status, a.reason])).toEqual([
      ["1", "created", undefined],
      ["2", "skipped", "username_conflict"],
      ["3", "skipped", "invalid_username"],
      ["4", "skipped", "invalid_hash"],
    ]);
    expect(r.body!.preregistrations).toMatchObject({ created: 2, alreadyPresent: 0, linkedToPlayer: 1 });

    const [neuf] = await db.select().from(players).where(eq(players.username, "Neuf"));
    expect(neuf).toMatchObject({ email: null, passwordHash: hash, consentVersion: "jeu:ascendrya", createdAt: new Date("2026-10-01T10:00:00.000Z") });
    expect(accounts[0]!.playerId).toBe(neuf!.id);
    // Rien n'est écrasé chez le joueur web.
    expect((await db.select().from(players).where(eq(players.id, web.player.id)))[0]!.passwordHash).toBe(webHashBefore);

    const subs = await db.select().from(subscriptions);
    const fan = subs.find((s) => s.email === "fan@exemple.fr");
    expect(fan).toMatchObject({ gameId: "g-ascendrya", source: "ascendrya-import", confirmedAt: new Date(1_760_000_100_000), consentTextVersion: "v2", playerId: null, locale: "fr" });
    const deja = subs.find((s) => s.email === "deja@exemple.fr");
    expect(deja).toMatchObject({ confirmedAt: null, playerId: web.player.id, locale: "en" });

    // Relance : tout est « linked » / « alreadyPresent ».
    const again = await call(importRoute, "import", body);
    expect((again.body!.accounts as { status: string }[]).map((a) => a.status)).toEqual(["linked", "skipped", "skipped", "skipped"]);
    expect(again.body!.preregistrations).toMatchObject({ created: 0, alreadyPresent: 2, linkedToPlayer: 0 });
    expect(await db.select().from(players)).toHaveLength(2);
    expect(await db.select().from(subscriptions)).toHaveLength(2);
  });

  it("400 si le jeu est inconnu de Kalyos alors qu'il y a des préinscriptions (rien n'est importé)", async () => {
    const hash = await ascendryaHash("pw");
    const r = await call(importRoute, "import", {
      game: "ascendrya",
      accounts: [{ externalId: 1, username: "Neuf", passwordHash: hash }],
      preregistrations: [{ email: "a@b.fr", consentAt: 1_760_000_000_000 }],
    });
    expect(r).toMatchObject({ status: 400, body: { error: "invalid" } });
    expect(await db.select().from(players)).toHaveLength(0);
    expect((await call(importRoute, "import", { accounts: [] })).status).toBe(400);
  });
});

describe("parseGameDate", () => {
  it("millisecondes, secondes, ISO, absente", () => {
    expect(parseGameDate(1_760_000_000_000)?.getTime()).toBe(1_760_000_000_000);
    expect(parseGameDate(1_760_000_000)?.getTime()).toBe(1_760_000_000_000);
    expect(parseGameDate("1760000000000")?.getTime()).toBe(1_760_000_000_000);
    expect(parseGameDate("2026-10-01T10:00:00.000Z")?.toISOString()).toBe("2026-10-01T10:00:00.000Z");
    expect(parseGameDate(null)).toBeNull();
    expect(parseGameDate("n'importe quoi")).toBeNull();
  });
});
