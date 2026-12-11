// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  MAX_SAVE_BYTES,
  achievements,
  apiTokens,
  cloudSaves,
  games,
  leaderboardScores,
  leaderboards,
  loginAttempts,
  playerAchievements,
  playerSessions,
  players,
} from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { sql } from "drizzle-orm";
import { deletePlayerAccount, exportPlayerData, registerPlayer } from "@/lib/players/accounts";
import { createApiToken } from "@/lib/players/tokens";
import { GET as getSave, PUT as putSave, DELETE as deleteSave } from "@/app/api/v1/games/[slug]/saves/[slot]/route";
import { GET as listSavesRoute } from "@/app/api/v1/games/[slug]/saves/route";
import { GET as listAchRoute } from "@/app/api/v1/games/[slug]/achievements/route";
import { POST as unlockRoute } from "@/app/api/v1/games/[slug]/achievements/[key]/unlock/route";
import { GET as getBoardRoute } from "@/app/api/v1/games/[slug]/leaderboards/[key]/route";
import { POST as postScoreRoute } from "@/app/api/v1/games/[slug]/leaderboards/[key]/scores/route";
import { saveAchievement, saveLeaderboard, deleteLeaderboard, KeyTakenError } from "./admin";
import { getLeaderboard, listPublicLeaderboards, submitScore } from "./leaderboards";
import { SCORE_LIMIT_MAX, SAVE_WRITE_LIMIT_DEFAULT, saveWriteLimit } from "./rate-limit";
import { putSave as putSaveDb } from "./saves";
import { achievementSchema, leaderboardSchema } from "./validation";

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;

vi.mock("@/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/client")>()),
  getDb: () => db,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const PW = "un-mot-de-passe-solide";
const BASE = "http://localhost/api/v1/games";

async function seedGame(slug: string) {
  const id = `g-${slug}`;
  await db.insert(games).values({ id, slug, name: slug, pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: new Date() });
  return id;
}

async function newPlayer(name: string, gameSlug: string) {
  // Pseudo de connexion (3 caractères minimum) distinct du nom affiché, que les classements montrent.
  const r = await registerPlayer(db, { email: `${name}@ex.fr`, username: `u_${name}`, password: PW, consent: "on" }, null);
  if (r.status !== 201) throw new Error("inscription refusée");
  await db.update(players).set({ displayName: name }).where(eq(players.id, r.player.id));
  r.player.displayName = name;
  const [game] = await db.select().from(games).where(eq(games.slug, gameSlug));
  const { token } = await createApiToken(db, { playerId: r.player.id, gameId: game!.id });
  return { player: r.player, token };
}

const call = <P extends Record<string, string>>(
  handler: (req: Request, ctx: { params: Promise<P> }) => Promise<Response>,
  method: string,
  path: string,
  params: P,
  token: string | null,
  body?: unknown,
  rawBody?: string,
) =>
  handler(
    new Request(`${BASE}${path}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
      body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
    }),
    { params: Promise.resolve(params) },
  );

const addAchievement = async (gameId: string, key: string, hidden = false) => {
  const id = randomUUID();
  await db.insert(achievements).values({ id, gameId, key, name: `Nom ${key}`, description: `Desc ${key}`, hidden, createdAt: new Date() });
  return id;
};
const addBoard = async (gameId: string, key: string, order: "desc" | "asc" = "desc", bounds: { minScore?: number; maxScore?: number } = {}) => {
  const id = randomUUID();
  await db.insert(leaderboards).values({ id, gameId, key, name: `Classement ${key}`, order, createdAt: new Date(), ...bounds });
  return id;
};

beforeEach(async () => {
  db = await createTestDb();
  await seedGame("ascendrya");
  await seedGame("projet-2");
});

describe("sauvegardes cloud", () => {
  it("PUT crée (version 0 -> 1), GET relit, checksum SHA-256, liste sans les données", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    const p = { slug: "ascendrya", slot: "3" };
    expect((await call(getSave, "GET", "/ascendrya/saves/3", p, token)).status).toBe(404);

    const put = await call(putSave, "PUT", "/ascendrya/saves/3", p, token, { data: { niveau: 4, pv: [1, 2] }, version: 0 });
    expect(put.status).toBe(200);
    const saved = await put.json();
    expect(saved).toMatchObject({ slot: 3, version: 1, data: { niveau: 4, pv: [1, 2] } });
    expect(saved.checksum).toMatch(/^[0-9a-f]{64}$/);

    const got = await (await call(getSave, "GET", "/ascendrya/saves/3", p, token)).json();
    expect(got).toMatchObject({ version: 1, checksum: saved.checksum, data: { niveau: 4, pv: [1, 2] } });

    const list = await (await call(listSavesRoute, "GET", "/ascendrya/saves", { slug: "ascendrya" }, token)).json();
    expect(list.saves).toHaveLength(1);
    expect(list.saves[0]).toMatchObject({ slot: 3, version: 1 });
    expect(list.saves[0]).not.toHaveProperty("data");
  });

  it("concurrence optimiste : bonne version -> +1, mauvaise version -> 409 avec la version serveur", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    const p = { slug: "ascendrya", slot: "0" };
    const put = (version: number, data: unknown) => call(putSave, "PUT", "/ascendrya/saves/0", p, token, { data, version });
    expect((await put(0, { a: 1 })).status).toBe(200);
    expect((await (await put(1, { a: 2 })).json()).version).toBe(2);

    const stale = await put(1, { a: 3 });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({
      error: { code: "conflict", message: expect.any(String), server_version: 2 },
    });
    // Créer par-dessus un emplacement existant (version 0) est aussi un conflit.
    const dup = await put(0, { a: 9 });
    expect(dup.status).toBe(409);
    expect((await dup.json()).error.server_version).toBe(2);
    // Version future : conflit également ; rien n'a été écrasé.
    expect((await put(5, { a: 9 })).status).toBe(409);
    expect((await (await call(getSave, "GET", "/ascendrya/saves/0", p, token)).json()).data).toEqual({ a: 2 });
  });

  it("deux écritures concurrentes avec la même version : une seule réussit", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    const p = { slug: "ascendrya", slot: "1" };
    await call(putSave, "PUT", "/ascendrya/saves/1", p, token, { data: 0, version: 0 });
    const res = await Promise.all(
      [1, 2, 3].map((n) => call(putSave, "PUT", "/ascendrya/saves/1", p, token, { data: n, version: 1 })),
    );
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it("413 au-delà d'1 Mo (corps ou données), accepté pile à la limite", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    const p = { slug: "ascendrya", slot: "2" };
    // data = "xxxx" : la sérialisation JSON ajoute 2 guillemets.
    const exact = "x".repeat(MAX_SAVE_BYTES - 2);
    const ok = await call(putSave, "PUT", "/ascendrya/saves/2", p, token, { data: exact, version: 0 });
    expect(ok.status).toBe(200);
    const over = await call(putSave, "PUT", "/ascendrya/saves/2", p, token, { data: exact + "x", version: 1 });
    expect(over.status).toBe(413);
    expect((await over.json()).error.code).toBe("payload_too_large");
    // Corps gigantesque : refusé sans être traité.
    const huge = await call(putSave, "PUT", "/ascendrya/saves/2", p, token, undefined, "x".repeat(MAX_SAVE_BYTES + 10_000));
    expect(huge.status).toBe(413);
    expect((await (await call(getSave, "GET", "/ascendrya/saves/2", p, token)).json()).version).toBe(1);
  });

  it("valide emplacement et corps (400), DELETE idempotent (204)", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    for (const slot of ["10", "-1", "abc", "1.5"]) {
      const r = await call(getSave, "GET", `/ascendrya/saves/${slot}`, { slug: "ascendrya", slot }, token);
      expect(r.status).toBe(400);
    }
    const p = { slug: "ascendrya", slot: "4" };
    for (const body of [{ version: 0 }, { data: 1 }, { data: 1, version: -1 }, { data: 1, version: 1.5 }, { data: 1, version: "0" }]) {
      expect((await call(putSave, "PUT", "/ascendrya/saves/4", p, token, body)).status).toBe(400);
    }
    expect((await call(putSave, "PUT", "/ascendrya/saves/4", p, token, undefined, "pas du json")).status).toBe(400);

    await call(putSave, "PUT", "/ascendrya/saves/4", p, token, { data: null, version: 0 });
    expect((await call(deleteSave, "DELETE", "/ascendrya/saves/4", p, token)).status).toBe(204);
    expect((await call(deleteSave, "DELETE", "/ascendrya/saves/4", p, token)).status).toBe(204);
    expect((await call(getSave, "GET", "/ascendrya/saves/4", p, token)).status).toBe(404);
  });

  it("les sauvegardes sont isolées par joueur", async () => {
    const a = await newPlayer("alice", "ascendrya");
    const b = await newPlayer("bob", "ascendrya");
    const p = { slug: "ascendrya", slot: "0" };
    await call(putSave, "PUT", "/ascendrya/saves/0", p, a.token, { data: "alice", version: 0 });
    expect((await call(getSave, "GET", "/ascendrya/saves/0", p, b.token)).status).toBe(404);
    expect((await call(putSave, "PUT", "/ascendrya/saves/0", p, b.token, { data: "bob", version: 0 })).status).toBe(200);
    expect((await (await call(getSave, "GET", "/ascendrya/saves/0", p, a.token)).json()).data).toBe("alice");
  });
});

describe("jeton d'un autre jeu et authentification", () => {
  it("401 sans jeton, 403 forbidden_game avec le jeton d'un autre jeu, sur toutes les routes", async () => {
    const { token: other } = await newPlayer("alice", "projet-2");
    const slug = "ascendrya";
    const calls = await Promise.all([
      call(listSavesRoute, "GET", `/${slug}/saves`, { slug }, other),
      call(getSave, "GET", `/${slug}/saves/0`, { slug, slot: "0" }, other),
      call(putSave, "PUT", `/${slug}/saves/0`, { slug, slot: "0" }, other, { data: 1, version: 0 }),
      call(deleteSave, "DELETE", `/${slug}/saves/0`, { slug, slot: "0" }, other),
      call(listAchRoute, "GET", `/${slug}/achievements`, { slug }, other),
      call(unlockRoute, "POST", `/${slug}/achievements/x/unlock`, { slug, key: "x" }, other),
      call(getBoardRoute, "GET", `/${slug}/leaderboards/x`, { slug, key: "x" }, other),
      call(postScoreRoute, "POST", `/${slug}/leaderboards/x/scores`, { slug, key: "x" }, other, { score: 1 }),
    ]);
    for (const r of calls) {
      expect(r.status).toBe(403);
      expect((await r.json()).error.code).toBe("forbidden_game");
    }
    const anon = await call(listSavesRoute, "GET", `/${slug}/saves`, { slug }, null);
    expect(anon.status).toBe(401);
    // Et aucune écriture n'a eu lieu.
    expect(await db.select().from(cloudSaves)).toHaveLength(0);
  });
});

describe("succès", () => {
  it("les succès cachés non débloqués n'exposent ni nom ni description ; débloqués, ils les révèlent", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    await addAchievement("g-ascendrya", "premier-pas");
    await addAchievement("g-ascendrya", "secret.final", true);
    await addAchievement("g-projet-2", "autre-jeu");
    const slug = "ascendrya";
    const list = async () => (await (await call(listAchRoute, "GET", `/${slug}/achievements`, { slug }, token)).json()).achievements;

    let items = await list();
    expect(items).toHaveLength(2); // pas celui de l'autre jeu
    expect(items.find((a: { key: string }) => a.key === "premier-pas")).toMatchObject({ name: "Nom premier-pas", hidden: false, unlocked: false });
    expect(items.find((a: { key: string }) => a.key === "secret.final")).toEqual({
      key: "secret.final",
      hidden: true,
      name: null,
      description: null,
      unlocked: false,
      unlocked_at: null,
    });

    const unlock = await call(unlockRoute, "POST", `/${slug}/achievements/secret.final/unlock`, { slug, key: "secret.final" }, token);
    expect(unlock.status).toBe(200);
    items = await list();
    expect(items.find((a: { key: string }) => a.key === "secret.final")).toMatchObject({
      name: "Nom secret.final",
      description: "Desc secret.final",
      unlocked: true,
    });
  });

  it("le déblocage est idempotent (date d'origine conservée) ; 404 inconnu, 400 clé invalide", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    await addAchievement("g-ascendrya", "a1");
    const slug = "ascendrya";
    const unlock = (key: string) => call(unlockRoute, "POST", `/${slug}/achievements/${key}/unlock`, { slug, key }, token);
    const first = await (await unlock("a1")).json();
    expect(first).toMatchObject({ key: "a1", unlocked: true, newly_unlocked: true });
    await new Promise((r) => setTimeout(r, 5));
    const second = await (await unlock("a1")).json();
    expect(second).toMatchObject({ newly_unlocked: false, unlocked_at: first.unlocked_at });
    expect(await db.select().from(playerAchievements)).toHaveLength(1);
    expect((await unlock("inconnu")).status).toBe(404);
    expect((await unlock("Pas Valide!")).status).toBe(400);
  });
});

describe("classements", () => {
  it("admin : bornes par défaut sûres, champs vides acceptés, min > max et non-entiers refusés, édition des bornes", async () => {
    const base = { key: "k", name: "K", order: "desc" };
    expect(leaderboardSchema.parse({ ...base, minScore: "", maxScore: "" })).toMatchObject({ minScore: 0, maxScore: 1_000_000_000 });
    expect(leaderboardSchema.parse(base)).toMatchObject({ minScore: 0, maxScore: 1_000_000_000 });
    expect(leaderboardSchema.parse({ ...base, minScore: "-50", maxScore: "50" })).toMatchObject({ minScore: -50, maxScore: 50 });
    for (const bad of [{ minScore: "10", maxScore: "5" }, { minScore: "1.5" }, { maxScore: "abc" }, { maxScore: "1e400" }]) {
      expect(leaderboardSchema.safeParse({ ...base, ...bad }).success).toBe(false);
    }
    const lb = await saveLeaderboard(db, "g-ascendrya", leaderboardSchema.parse({ ...base, minScore: "5", maxScore: "10" }));
    expect(lb).toMatchObject({ minScore: 5, maxScore: 10 });
    const edited = await saveLeaderboard(db, "g-ascendrya", leaderboardSchema.parse({ ...base, id: lb.id, minScore: "0", maxScore: "99" }));
    expect(edited).toMatchObject({ minScore: 0, maxScore: 99, order: "desc" });
  });

  it("garde le meilleur score selon l'ordre (desc)", async () => {
    const { player, token } = await newPlayer("alice", "ascendrya");
    await addBoard("g-ascendrya", "points", "desc");
    const slug = "ascendrya";
    const post = async (score: number) =>
      (await call(postScoreRoute, "POST", `/${slug}/leaderboards/points/scores`, { slug, key: "points" }, token, { score })).json();
    expect(await post(100)).toMatchObject({ best: 100, improved: true, rank: 1 });
    expect(await post(50)).toMatchObject({ submitted: 50, best: 100, improved: false });
    expect(await post(100)).toMatchObject({ best: 100, improved: false });
    expect(await post(250)).toMatchObject({ best: 250, improved: true });
    const rows = await db.select().from(leaderboardScores).where(eq(leaderboardScores.playerId, player.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.score).toBe(250);
  });

  it("garde le meilleur score selon l'ordre (asc : le plus petit gagne), scores négatifs acceptés", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    await addBoard("g-ascendrya", "chrono", "asc", { minScore: -1000 });
    const slug = "ascendrya";
    const post = async (score: number) =>
      (await call(postScoreRoute, "POST", `/${slug}/leaderboards/chrono/scores`, { slug, key: "chrono" }, token, { score })).json();
    expect(await post(5000)).toMatchObject({ best: 5000, improved: true });
    expect(await post(7000)).toMatchObject({ best: 5000, improved: false });
    expect(await post(4200)).toMatchObject({ best: 4200, improved: true });
    expect(await post(-3)).toMatchObject({ best: -3, improved: true });
  });

  it("valide le score (entier) et le classement (404)", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    await addBoard("g-ascendrya", "points");
    const slug = "ascendrya";
    const post = (key: string, body: unknown) =>
      call(postScoreRoute, "POST", `/${slug}/leaderboards/${key}/scores`, { slug, key }, token, body);
    for (const body of [{}, { score: "12" }, { score: 1.5 }, { score: null }, { score: 1e300 }]) {
      expect((await post("points", body)).status).toBe(400);
    }
    expect((await post("inconnu", { score: 1 })).status).toBe(404);
  });

  it("bornes par défaut (0 à 1e9) : 422 score_out_of_range hors bornes, rien n'est enregistré", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    await addBoard("g-ascendrya", "points");
    const slug = "ascendrya";
    const post = (score: number) => call(postScoreRoute, "POST", `/${slug}/leaderboards/points/scores`, { slug, key: "points" }, token, { score });
    for (const score of [-1, 1_000_000_001, Number.MAX_SAFE_INTEGER]) {
      const res = await post(score);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ error: { code: "score_out_of_range", min: 0, max: 1_000_000_000 } });
    }
    expect(await db.select().from(leaderboardScores)).toHaveLength(0);
    expect((await post(0)).status).toBe(200);
    expect((await post(1_000_000_000)).status).toBe(200);
  });

  it("bornes personnalisées par classement, valables dans les deux sens", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    await addBoard("g-ascendrya", "niveau", "desc", { minScore: 1, maxScore: 50 });
    await addBoard("g-ascendrya", "temps", "asc", { minScore: 10_000, maxScore: 3_600_000 });
    const slug = "ascendrya";
    const post = (key: string, score: number) => call(postScoreRoute, "POST", `/${slug}/leaderboards/${key}/scores`, { slug, key }, token, { score });
    expect((await post("niveau", 51)).status).toBe(422);
    expect((await post("niveau", 0)).status).toBe(422);
    expect((await post("niveau", 50)).status).toBe(200);
    expect((await post("temps", 9_999)).status).toBe(422);
    expect((await post("temps", 3_600_001)).status).toBe(422);
    expect((await post("temps", 12_345)).status).toBe(200);
  });

  it("rang avec ex æquo, top N, display_name seulement, option around_me", async () => {
    await addBoard("g-ascendrya", "points", "desc");
    const lb = (await db.select().from(leaderboards))[0]!;
    const names = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
    const scores = [900, 800, 800, 700, 600, 500, 400];
    const users = [];
    for (const n of names) users.push(await newPlayer(n, "ascendrya"));
    for (const [i, u] of users.entries()) {
      await db.insert(leaderboardScores).values({ id: randomUUID(), leaderboardId: lb.id, playerId: u.player.id, score: scores[i]!, updatedAt: new Date(1000 + i) });
    }
    const me = users[4]!; // p5, score 600 : rang 5 (800 en double occupe les rangs 2 et 2)
    const top = await getLeaderboard(db, "g-ascendrya", "points", me.player.id, { limit: 3 });
    expect(top.entries.map((e) => [e.rank, e.display_name, e.score])).toEqual([
      [1, "p1", 900],
      [2, "p2", 800],
      [2, "p3", 800],
    ]);
    expect(top.me).toEqual({ rank: 5, score: 600 });
    expect(JSON.stringify(top)).not.toMatch(/@ex\.fr/);
    expect(top.entries.every((e) => !("playerId" in e) && !("email" in e))).toBe(true);

    const around = await getLeaderboard(db, "g-ascendrya", "points", me.player.id, { limit: 3, aroundMe: true });
    expect(around.entries.map((e) => [e.rank, e.display_name, e.is_me])).toEqual([
      [4, "p4", false],
      [5, "p5", true],
      [6, "p6", false],
    ]);
    // Autour d'un joueur sans score : retombe sur le top.
    const stranger = await newPlayer("zoe", "ascendrya");
    const none = await getLeaderboard(db, "g-ascendrya", "points", stranger.player.id, { limit: 2, aroundMe: true });
    expect(none.me).toBeNull();
    expect(none.entries.map((e) => e.display_name)).toEqual(["p1", "p2"]);
    // Fenêtre au sommet : pas de décalage négatif.
    const first = await getLeaderboard(db, "g-ascendrya", "points", users[0]!.player.id, { limit: 3, aroundMe: true });
    expect(first.entries[0]).toMatchObject({ rank: 1, display_name: "p1", is_me: true });
  });

  it("route : limit et around_me validés (limit ≤ 100)", async () => {
    const { token } = await newPlayer("alice", "ascendrya");
    await addBoard("g-ascendrya", "points");
    const slug = "ascendrya";
    const get = (qs: string) =>
      call(getBoardRoute, "GET", `/${slug}/leaderboards/points${qs}`, { slug, key: "points" }, token);
    expect((await get("?limit=100")).status).toBe(200);
    for (const qs of ["?limit=101", "?limit=0", "?limit=abc", "?around_me=peut-etre"]) expect((await get(qs)).status).toBe(400);
    const ok = await (await get("")).json();
    expect(ok).toMatchObject({ leaderboard: { key: "points", order: "desc" }, entries: [], me: null });
  });

  it("rate limit : 30 envois par minute et par joueur, puis 429 avec Retry-After, fenêtre qui se rouvre", async () => {
    const a = await newPlayer("alice", "ascendrya");
    const b = await newPlayer("bob", "ascendrya");
    await addBoard("g-ascendrya", "points");
    const t0 = new Date("2026-12-08T10:00:00Z");
    for (let i = 0; i < SCORE_LIMIT_MAX; i++) await submitScore(db, "g-ascendrya", "points", a.player.id, i, t0);
    await expect(submitScore(db, "g-ascendrya", "points", a.player.id, 999, new Date(t0.getTime() + 1000))).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      headers: { "Retry-After": "59" },
    });
    // Un autre joueur n'est pas concerné.
    await expect(submitScore(db, "g-ascendrya", "points", b.player.id, 1, t0)).resolves.toBeTruthy();
    // Après la minute, ça repart.
    await expect(submitScore(db, "g-ascendrya", "points", a.player.id, 1000, new Date(t0.getTime() + 61_000))).resolves.toMatchObject({ best: 1000 });
    // Via la route : 429 en JSON uniforme.
    const slug = "ascendrya";
    let last: Response | undefined;
    for (let i = 0; i < SCORE_LIMIT_MAX + 1; i++) {
      last = await call(postScoreRoute, "POST", `/${slug}/leaderboards/points/scores`, { slug, key: "points" }, b.token, { score: i });
    }
    expect(last?.status).toBe(429);
    expect(last?.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect((await last!.json()).error.code).toBe("rate_limited");
  });

  it("rate limit des sauvegardes : 30 écritures/min puis 429, isolation joueur et jeu, fenêtre qui se rouvre", async () => {
    const a = await newPlayer("alice", "ascendrya");
    const b = await newPlayer("bob", "ascendrya");
    const t0 = new Date("2026-12-08T10:00:00Z");
    const put = (playerId: string, gameId: string, now: Date, version = 0) => putSaveDb(db, playerId, gameId, 0, { data: 1, version }, now);
    // 30 écritures acceptées (la 1re crée, les suivantes écrasent avec la bonne version).
    for (let i = 0; i < SAVE_WRITE_LIMIT_DEFAULT; i++) await put(a.player.id, "g-ascendrya", t0, i);
    await expect(put(a.player.id, "g-ascendrya", new Date(t0.getTime() + 1000), 30)).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      headers: { "Retry-After": "59" },
    });
    // Isolation entre joueurs et entre jeux.
    await expect(put(b.player.id, "g-ascendrya", t0)).resolves.toBeTruthy();
    await expect(put(a.player.id, "g-projet-2", t0)).resolves.toBeTruthy();
    // Après la fenêtre, ça repart.
    await expect(put(a.player.id, "g-ascendrya", new Date(t0.getTime() + 61_000), 30)).resolves.toMatchObject({ version: 31 });
    // La clé stockée ne contient ni e-mail ni nom.
    const keys = (await db.select().from(loginAttempts)).map((r) => r.key).filter((k) => k.startsWith("save-write:"));
    expect(keys.join()).not.toMatch(/@|alice/);
    // Via la route : 429 JSON uniforme avec Retry-After (jeton de bob sur ascendrya).
    let last: Response | undefined;
    for (let i = 0; i < SAVE_WRITE_LIMIT_DEFAULT + 1; i++) {
      last = await call(putSave, "PUT", "/ascendrya/saves/5", { slug: "ascendrya", slot: "5" }, b.token, { data: i, version: 0 });
    }
    expect(last?.status).toBe(429);
    expect(last?.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect((await last!.json()).error.code).toBe("rate_limited");
  });

  it("SAVE_WRITE_LIMIT_PER_MIN configure la limite (valeur invalide -> 30)", () => {
    expect(saveWriteLimit({ SAVE_WRITE_LIMIT_PER_MIN: "5" })).toBe(5);
    for (const v of [undefined, "", "0", "-3", "abc", "2.5"]) expect(saveWriteLimit({ SAVE_WRITE_LIMIT_PER_MIN: v })).toBe(30);
  });

  it("page publique : top 10 de chaque classement, pseudos seulement", async () => {
    const { player } = await newPlayer("alice", "ascendrya");
    await addBoard("g-ascendrya", "points");
    await submitScore(db, "g-ascendrya", "points", player.id, 42);
    const res = await listPublicLeaderboards(db, "g-ascendrya");
    expect(res).toHaveLength(1);
    expect(res[0]?.entries).toEqual([{ rank: 1, display_name: "alice", score: 42, is_me: false }]);
    expect(await listPublicLeaderboards(db, "g-projet-2")).toEqual([]);
  });
});

describe("admin (logique)", () => {
  it("clés validées, unicité par jeu, clé et ordre figés à l'édition", async () => {
    const parse = (o: object) => achievementSchema.safeParse({ id: "", name: "N", description: "", hidden: "on", ...o });
    expect(parse({ key: "ok_1.a-b" }).success).toBe(true);
    for (const key of ["", "A", "a b", "é", "x".repeat(65)]) expect(parse({ key }).success).toBe(false);
    expect(leaderboardSchema.safeParse({ id: "", key: "k", name: "N", order: "up" }).success).toBe(false);

    const input = achievementSchema.parse({ key: "k1", name: "Un", hidden: "on" });
    const a = await saveAchievement(db, "g-ascendrya", input);
    expect(a.hidden).toBe(true);
    await expect(saveAchievement(db, "g-ascendrya", input)).rejects.toBeInstanceOf(KeyTakenError);
    await saveAchievement(db, "g-projet-2", input); // même clé, autre jeu : OK
    const edited = await saveAchievement(db, "g-ascendrya", { ...input, id: a.id, key: "autre", name: "Deux", hidden: false });
    expect(edited).toMatchObject({ key: "k1", name: "Deux", hidden: false });

    const lb = await saveLeaderboard(db, "g-ascendrya", leaderboardSchema.parse({ key: "c", name: "C", order: "asc" }));
    const lb2 = await saveLeaderboard(db, "g-ascendrya", leaderboardSchema.parse({ id: lb.id, key: "x", name: "C2", order: "desc" }));
    expect(lb2).toMatchObject({ key: "c", name: "C2", order: "asc" });
  });

  it("supprimer un classement supprime ses scores", async () => {
    const { player } = await newPlayer("alice", "ascendrya");
    const id = await addBoard("g-ascendrya", "points");
    await submitScore(db, "g-ascendrya", "points", player.id, 1);
    await deleteLeaderboard(db, "g-ascendrya", id);
    expect(await db.select().from(leaderboardScores)).toHaveLength(0);
  });
});

describe("RGPD : export et suppression", () => {
  async function populate() {
    const a = await newPlayer("alice", "ascendrya");
    const b = await newPlayer("bob", "ascendrya");
    await addAchievement("g-ascendrya", "a1");
    await addBoard("g-ascendrya", "points");
    for (const u of [a, b]) {
      await call(putSave, "PUT", "/ascendrya/saves/0", { slug: "ascendrya", slot: "0" }, u.token, { data: { de: u.player.displayName }, version: 0 });
      await call(unlockRoute, "POST", "/ascendrya/achievements/a1/unlock", { slug: "ascendrya", key: "a1" }, u.token);
      await submitScore(db, "g-ascendrya", "points", u.player.id, 10);
    }
    return { a, b };
  }

  it("l'export contient sauvegardes, succès et scores du joueur (et seulement les siens)", async () => {
    const { a } = await populate();
    const data = await exportPlayerData(db, a.player.id);
    expect(data?.cloud_saves).toEqual([
      expect.objectContaining({ game: "ascendrya", slot: 0, version: 1, data: { de: "alice" }, checksum: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    ]);
    expect(data?.achievements).toEqual([expect.objectContaining({ game: "ascendrya", key: "a1", unlocked_at: expect.any(String) })]);
    expect(data?.leaderboard_scores).toEqual([
      expect.objectContaining({ game: "ascendrya", leaderboard: "points", score: 10, updated_at: expect.any(String) }),
    ]);
    expect(JSON.stringify(data)).not.toContain("bob");
  });

  it("la suppression du compte supprime en cascade sauvegardes, succès, scores et compteur de rate limit", async () => {
    const { a, b } = await populate();
    expect(await deletePlayerAccount(db, a.player.id, PW)).toEqual({ status: 204 });
    expect(await db.select().from(players).where(eq(players.id, a.player.id))).toHaveLength(0);
    const saves = await db.select().from(cloudSaves);
    expect(saves.map((s) => s.playerId)).toEqual([b.player.id]);
    expect((await db.select().from(playerAchievements)).map((s) => s.playerId)).toEqual([b.player.id]);
    expect((await db.select().from(leaderboardScores)).map((s) => s.playerId)).toEqual([b.player.id]);
    expect((await db.select().from(loginAttempts)).filter((r) => r.key.includes(a.player.id))).toHaveLength(0);
    // Aucune ligne ne référence plus le joueur, dans aucune table.
    const mine = (rows: { playerId: string }[]) => rows.filter((r) => r.playerId === a.player.id);
    expect(mine(await db.select().from(cloudSaves))).toHaveLength(0);
    expect(mine(await db.select().from(playerAchievements))).toHaveLength(0);
    expect(mine(await db.select().from(leaderboardScores))).toHaveLength(0);
    expect(mine(await db.select().from(apiTokens))).toHaveLength(0);
    expect(mine(await db.select().from(playerSessions))).toHaveLength(0);
    // Les définitions du jeu restent.
    expect(await db.select().from(achievements)).toHaveLength(1);
    expect(await db.select().from(leaderboards)).toHaveLength(1);
  });

  it("les clés étrangères sont actives (PRAGMA foreign_keys = 1)", async () => {
    const r = await db.get<{ foreign_keys: number }>(sql`PRAGMA foreign_keys`);
    expect(r.foreign_keys).toBe(1);
    const { createDb } = await import("@/db/client");
    const fresh = createDb(":memory:");
    expect((await fresh.$client.execute("PRAGMA foreign_keys")).rows[0]?.foreign_keys).toBe(1);
  });

  it("supprimer un jeu supprime en cascade ses données", async () => {
    await populate();
    await db.delete(games).where(eq(games.id, "g-ascendrya"));
    expect(await db.select().from(apiTokens)).toHaveLength(0);
    expect(await db.select().from(leaderboards)).toHaveLength(0);
    expect(await db.select().from(playerAchievements)).toHaveLength(0);
    expect(await db.select().from(cloudSaves)).toHaveLength(0);
    expect(await db.select().from(achievements)).toHaveLength(0);
    expect(await db.select().from(leaderboardScores)).toHaveLength(0);
  });
});
