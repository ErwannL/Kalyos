// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { games, releases } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { seedContent } from "@/db/seed";
import { eq } from "drizzle-orm";
import { gameSchema } from "@/lib/content/validation";
import { updateBanner, latestStableRelease } from "./banner";
import { fetchPublishedReleases, GithubImportError } from "./client";
import fixture from "./fixtures/release-published.json";
import { githubReleaseListSchema, planReleaseEvent, releaseEventSchema, toReleaseValues } from "./schemas";
import { signBody, verifySignature } from "./signature";
import { findGameByRepo, listReleases } from "./store";
import { handleGithubWebhook } from "./webhook";

const SECRET = "test-secret";
const raw = (o: unknown) => JSON.stringify(o);

describe("signature", () => {
  const body = raw(fixture);
  it("accepte la bonne signature", () => expect(verifySignature(SECRET, body, signBody(SECRET, body))).toBe(true));
  it("refuse une mauvaise signature", () => expect(verifySignature(SECRET, body, signBody("autre", body))).toBe(false));
  it("refuse un corps modifié", () => expect(verifySignature(SECRET, body + " ", signBody(SECRET, body))).toBe(false));
  it("refuse l'absence d'en-tête", () => {
    expect(verifySignature(SECRET, body, null)).toBe(false);
    expect(verifySignature(SECRET, body, "")).toBe(false);
  });
  it("refuse une longueur différente sans lever", () => {
    expect(verifySignature(SECRET, body, "sha256=abcd")).toBe(false);
    expect(verifySignature(SECRET, body, signBody(SECRET, body) + "00")).toBe(false);
  });
});

describe("schémas et mapping", () => {
  it("parse la fixture release publiée", () => {
    const e = releaseEventSchema.parse(fixture);
    expect(e.release.tag_name).toBe("v10.39.0");
    expect(e.repository.full_name).toBe("ErwannL/idleproject");
  });
  it("refuse un payload incomplet ou un repo mal formé", () => {
    expect(releaseEventSchema.safeParse({ action: "published" }).success).toBe(false);
    expect(releaseEventSchema.safeParse({ ...fixture, repository: { full_name: "pas un repo" } }).success).toBe(false);
    expect(releaseEventSchema.safeParse({ ...fixture, release: { ...fixture.release, html_url: "http://x.test/a" } }).success).toBe(false);
  });
  const ev = (action: string, release: Record<string, unknown> = {}) =>
    releaseEventSchema.parse({ ...fixture, action, release: { ...fixture.release, ...release } });
  it.each(["published", "edited", "released"])("%s -> upsert", (a) => {
    const plan = planReleaseEvent(ev(a));
    expect(plan.kind).toBe("upsert");
    if (plan.kind === "upsert") {
      expect(plan.values).toMatchObject({ githubReleaseId: 200039001, tag: "v10.39.0", name: "Ascendrya 10.39.0", prerelease: false });
      expect(plan.values.publishedAt.toISOString()).toBe("2026-12-08T09:05:00.000Z");
    }
  });
  it.each(["deleted", "unpublished"])("%s -> suppression", (a) => {
    expect(planReleaseEvent(ev(a))).toEqual({ kind: "delete", githubReleaseId: 200039001 });
  });
  it.each(["created", "prereleased", "edited-foo"])("%s -> ignoré", (a) => {
    expect(planReleaseEvent(ev(a)).kind).toBe("ignore");
  });
  it("ignore un brouillon et utilise le tag si le nom est vide", () => {
    expect(planReleaseEvent(ev("edited", { draft: true })).kind).toBe("ignore");
    expect(planReleaseEvent(ev("published", { published_at: null })).kind).toBe("ignore");
    const v = toReleaseValues({ ...ev("published").release, name: null, body: null });
    expect(v).toMatchObject({ name: "v10.39.0", bodyMarkdown: "" });
  });
});

describe("bannière", () => {
  const rel = (tag: string, day: number, prerelease = false) => ({
    tag, name: tag, htmlUrl: `https://github.com/x/y/releases/tag/${tag}`, publishedAt: new Date(Date.UTC(2026, 11, day)), prerelease,
  });
  const now = new Date(Date.UTC(2026, 11, 20));
  it("prend la dernière release stable récente", () => {
    expect(updateBanner([rel("v1", 1), rel("v2", 10), rel("v3-beta", 15, true)], now)?.tag).toBe("v2");
  });
  it("aucune bannière au-delà de 30 jours, sans release, ou avec prereleases seules", () => {
    expect(updateBanner([rel("v1", 1)], new Date(Date.UTC(2027, 0, 5)))).toBeNull();
    expect(updateBanner([], now)).toBeNull();
    expect(updateBanner([rel("b", 10, true)], now)).toBeNull();
  });
  it("latestStableRelease ignore l'ordre d'entrée", () => {
    expect(latestStableRelease([rel("v1", 1), rel("v9", 9), rel("v5", 5)])?.tag).toBe("v9");
  });
});

describe("client d'import", () => {
  const apiRelease = fixture.release;
  const ok = (data: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(data), { status }));
  it("appelle l'API avec les bons en-têtes, ignore les brouillons", async () => {
    const f = ok([apiRelease, { ...apiRelease, id: 2, tag_name: "v10.40.0", draft: true, published_at: null }]);
    const out = await fetchPublishedReleases("ErwannL/idleproject", { fetch: f, token: "tok" });
    expect(out).toHaveLength(1);
    expect(out[0]?.tag).toBe("v10.39.0");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/ErwannL/idleproject/releases?per_page=20");
    const h = init.headers as Record<string, string>;
    expect(h.Accept).toBe("application/vnd.github+json");
    expect(h["X-GitHub-Api-Version"]).toBe("2022-11-28");
    expect(h.Authorization).toBe("Bearer tok");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("n'envoie pas d'Authorization sans token", async () => {
    const f = ok([]);
    await fetchPublishedReleases("a/b", { fetch: f });
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>).Authorization).toBeUndefined();
  });
  it("traduit les erreurs", async () => {
    const code = (p: Promise<unknown>) => p.then(() => "ok", (e: GithubImportError) => e.code);
    expect(await code(fetchPublishedReleases("a/b", { fetch: ok({}, 404) }))).toBe("not_found");
    const with403 = (h: Record<string, string>) => vi.fn(async () => new Response("{}", { status: 403, headers: h }));
    expect(await code(fetchPublishedReleases("a/b", { fetch: with403({ "x-ratelimit-remaining": "0" }) }))).toBe("rate_limited");
    expect(await code(fetchPublishedReleases("a/b", { fetch: with403({ "retry-after": "60" }) }))).toBe("rate_limited");
    expect(await code(fetchPublishedReleases("a/b", { fetch: with403({ "x-ratelimit-remaining": "42" }) }))).toBe("forbidden");
    expect(await code(fetchPublishedReleases("a/b", { fetch: ok({}, 403) }))).toBe("forbidden");
    expect(await code(fetchPublishedReleases("a/b", { fetch: ok({}, 429) }))).toBe("rate_limited");
    expect(await code(fetchPublishedReleases("a/b", { fetch: ok({}, 500) }))).toBe("unavailable");
    expect(await code(fetchPublishedReleases("a/b", { fetch: ok({ pas: "une liste" }) }))).toBe("invalid_response");
    expect(await code(fetchPublishedReleases("a/b", { fetch: vi.fn(async () => { throw new Error("réseau"); }) }))).toBe("unavailable");
    expect(await code(fetchPublishedReleases("../etc", { fetch: ok([]) }))).toBe("invalid_repo");
  });
  it("la liste vide est valide", () => expect(githubReleaseListSchema.parse([])).toEqual([]));
});

describe("validation du champ repo", () => {
  const g = (githubRepo: string) =>
    gameSchema.safeParse({ slug: "a", name: "A", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", githubRepo });
  it("accepte owner/nom, vide -> null, refuse le reste", () => {
    expect(g("ErwannL/idleproject")).toMatchObject({ success: true, data: { githubRepo: "ErwannL/idleproject" } });
    expect(g("")).toMatchObject({ success: true, data: { githubRepo: null } });
    for (const bad of ["idleproject", "a/b/c", "a b/c", "https://github.com/a/b", "../x", "a/.."]) {
      expect(g(bad).success).toBe(false);
    }
  });
});

describe("webhook (base en mémoire)", () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  beforeEach(async () => {
    db = await createTestDb();
    await seedContent(db);
    await db.update(games).set({ githubRepo: "erwannl/IdleProject" }).where(eq(games.slug, "ascendrya"));
  });
  const send = (payload: unknown, event = "release", secret: string | undefined = SECRET, sigSecret = SECRET) => {
    const rawBody = raw(payload);
    return handleGithubWebhook({ db, secret, rawBody, signature: signBody(sigSecret, rawBody), event });
  };
  const asc = async () => (await findGameByRepo(db, "ErwannL/idleproject"))!;

  it("503 sans secret, 401 sans/mauvaise signature", async () => {
    expect((await send(fixture, "release", "")).status).toBe(503);
    expect((await send(fixture, "release", SECRET, "faux")).status).toBe(401);
    const r = await handleGithubWebhook({ db, secret: SECRET, rawBody: raw(fixture), signature: null, event: "release" });
    expect(r.status).toBe(401);
    expect(await listReleases(db, (await asc()).id)).toHaveLength(0);
  });
  it("ping -> 200, autre événement -> 202", async () => {
    expect((await send({ zen: "Keep it logically awesome.", hook_id: 1 }, "ping")).status).toBe(200);
    expect((await send({ ref: "x" }, "push")).status).toBe(202);
  });
  it("published -> upsert idempotent, repo insensible à la casse", async () => {
    const r = await send(fixture);
    expect(r).toMatchObject({ status: 200, revalidateSlug: "ascendrya" });
    await send(fixture);
    await send({ ...fixture, action: "edited", release: { ...fixture.release, name: "Renommée" } });
    const list = await listReleases(db, (await asc()).id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ tag: "v10.39.0", name: "Renommée", githubReleaseId: 200039001 });
  });
  it("repo inconnu -> 202 sans écriture ; brouillon -> 202", async () => {
    const other = { ...fixture, repository: { ...fixture.repository, full_name: "x/inconnu" } };
    expect((await send(other)).status).toBe(202);
    expect((await send({ ...fixture, release: { ...fixture.release, draft: true } })).status).toBe(202);
    expect(await db.select().from(releases)).toHaveLength(0);
  });
  it("deleted / unpublished -> suppression", async () => {
    await send(fixture);
    expect((await send({ ...fixture, action: "deleted" })).status).toBe(200);
    expect(await db.select().from(releases)).toHaveLength(0);
    await send(fixture);
    await send({ ...fixture, action: "unpublished" });
    expect(await db.select().from(releases)).toHaveLength(0);
  });
  it("published (prerelease comprise) -> audit automatique avec le repo et la référence cible ; jamais sur edited/deleted ni repo inconnu", async () => {
    const autoAudit = vi.fn(async () => {});
    const go = (payload: unknown) => {
      const rawBody = raw(payload);
      return handleGithubWebhook({ db, secret: SECRET, rawBody, signature: signBody(SECRET, rawBody), event: "release", announce: async () => {}, autoAudit });
    };
    expect((await go(fixture)).status).toBe(200);
    expect(autoAudit).toHaveBeenCalledTimes(1);
    expect(autoAudit).toHaveBeenCalledWith("ErwannL/idleproject", "main");
    const sha = "d".repeat(40);
    await go({ ...fixture, release: { ...fixture.release, prerelease: true, target_commitish: sha } });
    expect(autoAudit).toHaveBeenLastCalledWith("ErwannL/idleproject", sha);
    await go({ ...fixture, action: "released" });
    expect(autoAudit).toHaveBeenCalledTimes(3);
    await go({ ...fixture, action: "edited" });
    await go({ ...fixture, action: "deleted" });
    await go({ ...fixture, repository: { ...fixture.repository, full_name: "x/inconnu" } });
    await go({ ...fixture, release: { ...fixture.release, draft: true } });
    expect(autoAudit).toHaveBeenCalledTimes(3);
  });
  it("une erreur de l'audit automatique ne change pas la réponse du webhook", async () => {
    const rawBody = raw(fixture);
    const r = await handleGithubWebhook({
      db, secret: SECRET, rawBody, signature: signBody(SECRET, rawBody), event: "release",
      announce: async () => {},
      autoAudit: async () => {
        throw new Error("boom");
      },
    });
    expect(r).toMatchObject({ status: 200, revalidateSlug: "ascendrya" });
  });
  it("payload invalide signé -> 400", async () => {
    expect((await send({ action: "published" })).status).toBe(400);
  });
});
