// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { games } from "@/db/schema";
import { auditCardTitle, latestAudit, listAuditsForRepo, notifyOrqeaDisabled, orqeaAuditConfigFromEnv, recordAudit, runAutoAudit, fetchDefaultBranchHead } from "./index";

const REPO = "kalyos-e2e/demo-secret";
const BASE = "b".repeat(40);
const HEAD = "a".repeat(40);
const AWS = "AKI" + "A" + "QWERTYUIOPASDFGH"; // faux secret, jamais en littéral
const API = "http://gh.test";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

type Route = Response | (() => Response) | Error;
const json = (b: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", ...headers } });
const repoOk = (o: Record<string, unknown> = {}) => json({ private: false, license: { spdx_id: "MIT" }, default_branch: "main", ...o });

/** Faux fetch : table chemin -> réponse ; chemin inconnu -> 404. Garde la liste des appels. */
function fakeFetch(routes: Record<string, Route>) {
  const calls: string[] = [];
  const f = vi.fn(async (input: string | URL | Request) => {
    const path = String(input).replace(API, "");
    calls.push(path);
    const r = routes[path];
    if (r instanceof Error) throw r;
    if (!r) return json({ message: "Not Found" }, 404);
    return typeof r === "function" ? r() : r.clone();
  });
  return { f: f as unknown as typeof fetch, calls };
}

const cmp = () => `/repos/${REPO}/compare/${BASE}...${HEAD}`;
const compareWith = (files: unknown[]) => ({ [cmp()]: json({ files }) });
const dirtyFile = { filename: "src/config.ts", status: "modified", patch: `@@ -1,1 +1,2 @@\n const a = 1;\n+const k = "${AWS}";` };
const cleanFile = { filename: "src/a.ts", status: "modified", patch: "@@ -1,1 +1,2 @@\n x\n+const b = 2;" };

const opts = (f: typeof fetch, extra: Record<string, unknown> = {}) => ({ headSha: HEAD, fetch: f, apiUrl: API, token: null, notify: vi.fn(async () => {}), ...extra });

async function linkedGame(linkPublic = true) {
  await db.insert(games).values({
    id: "g1", slug: "g", name: "G", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233",
    githubRepo: REPO, githubLinkPublic: linkPublic, published: true, createdAt: new Date(), updatedAt: new Date(),
  } as never);
}
const manual = (verdict: "accepte" | "refuse", commitSha: string | null = BASE) =>
  recordAudit(db, {
    repo: REPO, verdict, trigger: "manuel", commitSha,
    reasons: verdict === "refuse" ? [{ code: "licence_tierce", detail: "Asset tiers sans licence" }] : [],
    report: "# Manuel",
  }, new Date(Date.UTC(2026, 11, 1)));

describe("runAutoAudit : risques", () => {
  it("faux secret dans une ligne ajoutée : refus 'secret', jeu décoché, aucune valeur dans le rapport ni les motifs", async () => {
    await manual("accepte");
    await linkedGame();
    const { f, calls } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith([cleanFile, dirtyFile]) });
    const o = opts(f);
    const r = await runAutoAudit(db, REPO, o);
    expect(r).toMatchObject({ recorded: true, verdict: "refuse", disabledGames: 1 });
    expect(r.reasons.map((x) => x.code)).toEqual(["secret"]);
    const a = (await latestAudit(db, REPO))!;
    expect(a).toMatchObject({ verdict: "refuse", trigger: "release", createdBy: null, commitSha: HEAD });
    expect(a.report).toContain("src/config.ts");
    expect(a.report).toContain("ligne 2");
    expect(a.report).toContain("AKIA…20");
    expect(a.report + a.reasons).not.toContain(AWS);
    expect(JSON.stringify(r)).not.toContain(AWS);
    const [g] = await db.select().from(games);
    expect(g!.githubLinkPublic).toBe(false);
    expect(o.notify).toHaveBeenCalledWith(REPO, r.reasons);
    expect(calls).toContain(cmp());
  });

  it("fichier sensible ajouté sans patch : refus", async () => {
    await manual("accepte");
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith([{ filename: "deploy/.env", status: "added" }]) });
    const r = await runAutoAudit(db, REPO, opts(f));
    expect(r.reasons.map((x) => x.code)).toEqual(["secret"]);
  });

  it("comparaison tronquée : le rapport le dit", async () => {
    await manual("accepte");
    const files = Array.from({ length: 300 }, (_, i) => ({ filename: `f${i}.ts`, status: "modified", patch: "@@ -1 +1 @@\n+ok" }));
    files[0] = dirtyFile as never;
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith(files) });
    await runAutoAudit(db, REPO, opts(f));
    expect((await latestAudit(db, REPO))!.report).toContain("tronquée");
  });

  it("fichier sans patch : signalé dans les limites", async () => {
    await manual("accepte");
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith([{ filename: "big.bin", status: "modified" }, dirtyFile]) });
    await runAutoAudit(db, REPO, opts(f));
    expect((await latestAudit(db, REPO))!.report).toContain("pas de diff exploitable");
  });

  it.each([
    ["repo privé", json({ private: true, license: { spdx_id: "MIT" } }), "Le repo est privé"],
    ["404", json({ message: "Not Found" }, 404), "introuvable"],
    ["403", json({ message: "Forbidden" }, 403), "introuvable"],
    ["5xx", json({}, 502), "impossible"],
    ["limite", json({}, 403, { "x-ratelimit-remaining": "0" }), "impossible"],
    ["réseau", new Error("ECONNRESET"), "impossible"],
  ] as const)("%s : refus prive_ou_inaccessible", async (_n, route, detail) => {
    await manual("accepte");
    await linkedGame();
    const { f } = fakeFetch({ [`/repos/${REPO}`]: route as Route });
    const r = await runAutoAudit(db, REPO, opts(f));
    expect(r).toMatchObject({ recorded: true, verdict: "refuse", disabledGames: 1 });
    expect(r.reasons[0]).toMatchObject({ code: "prive_ou_inaccessible" });
    expect(r.reasons[0]!.detail).toContain(detail);
  });

  it("licence absente : refus licence_absente", async () => {
    await manual("accepte");
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk({ license: null }), ...compareWith([cleanFile]) });
    const r = await runAutoAudit(db, REPO, opts(f));
    expect(r.reasons.map((x) => x.code)).toEqual(["licence_absente"]);
  });

  it("erreur réseau pendant la comparaison : refus par défaut", async () => {
    await manual("accepte");
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), [cmp()]: new Error("timeout") });
    const r = await runAutoAudit(db, REPO, opts(f));
    expect(r.reasons[0]!.detail).toContain("impossible");
  });

  it("la notification Orqea ne fait jamais échouer l'audit", async () => {
    await manual("accepte");
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith([dirtyFile]) });
    const r = await runAutoAudit(db, REPO, opts(f, { notify: async () => { throw new Error("boom"); } }));
    expect(r.recorded).toBe(true);
  });
});

describe("runAutoAudit : pas de risque", () => {
  it("dernier audit accepté + diff propre : accepté reconduit, jeu inchangé", async () => {
    await manual("accepte");
    await linkedGame();
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith([cleanFile]) });
    const o = opts(f);
    const r = await runAutoAudit(db, REPO, o);
    expect(r).toMatchObject({ recorded: true, verdict: "accepte", reasons: [], disabledGames: 0 });
    const a = (await latestAudit(db, REPO))!;
    expect(a).toMatchObject({ verdict: "accepte", trigger: "release", commitSha: HEAD, createdBy: null });
    expect(a.report).toContain("Contrôles automatiques OK depuis bbbbbbb");
    expect(a.report).toContain("contrôles manuels repris de l'audit du 2026-12-01");
    expect((await db.select().from(games))[0]!.githubLinkPublic).toBe(true);
    expect(o.notify).not.toHaveBeenCalled();
  });

  it("dernier audit refusé + diff propre : refus reconduit avec les mêmes motifs, jamais de réactivation", async () => {
    await manual("refuse");
    await linkedGame(false);
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith([cleanFile]) });
    const o = opts(f);
    const r = await runAutoAudit(db, REPO, o);
    expect(r).toMatchObject({ recorded: true, verdict: "refuse" });
    expect(r.reasons).toEqual([{ code: "licence_tierce", detail: "Asset tiers sans licence" }]);
    const a = (await latestAudit(db, REPO))!;
    expect(a.verdict).toBe("refuse");
    expect(a.report).toContain("ne réactive jamais");
    expect(o.notify).not.toHaveBeenCalled();
  });

  it("aucun audit précédent + rien trouvé : rien n'est enregistré", async () => {
    const commits = Array.from({ length: 3 }, (_, i) => String(i).repeat(40));
    const routes: Record<string, Route> = {
      [`/repos/${REPO}`]: repoOk(),
      [`/repos/${REPO}/commits?sha=${HEAD}&per_page=30`]: json(commits.map((sha) => ({ sha }))),
    };
    for (const sha of commits) routes[`/repos/${REPO}/commits/${sha}`] = json({ files: [cleanFile] });
    const { f } = fakeFetch(routes);
    const r = await runAutoAudit(db, REPO, opts(f));
    expect(r).toEqual({ recorded: false, verdict: null, reasons: [], disabledGames: 0, audit: null });
    expect(await listAuditsForRepo(db, REPO)).toHaveLength(0);
  });

  it("aucune base : scan des 30 derniers commits, secret trouvé avec son commit court", async () => {
    await linkedGame();
    const sha = "c".repeat(40);
    const { f, calls } = fakeFetch({
      [`/repos/${REPO}`]: repoOk(),
      [`/repos/${REPO}/commits?sha=${HEAD}&per_page=30`]: json([{ sha }]),
      [`/repos/${REPO}/commits/${sha}`]: json({ files: [dirtyFile] }),
    });
    const r = await runAutoAudit(db, REPO, opts(f));
    expect(r).toMatchObject({ recorded: true, verdict: "refuse", disabledGames: 1 });
    expect(calls.some((c) => c.includes("per_page=30"))).toBe(true);
    const a = (await latestAudit(db, REPO))!;
    expect(a.report).toContain("commit `ccccccc`");
    expect(a.report).not.toContain(AWS);
  });

  it("base introuvable (404 de la comparaison) : repli sur les commits récents, signalé", async () => {
    await manual("accepte");
    const { f } = fakeFetch({
      [`/repos/${REPO}`]: repoOk(),
      [`/repos/${REPO}/commits?sha=${HEAD}&per_page=30`]: json([]),
    });
    const r = await runAutoAudit(db, REPO, opts(f));
    expect(r.verdict).toBe("accepte");
    expect((await latestAudit(db, REPO))!.report).toContain("introuvable");
  });

  it("référence non SHA : résolue via GitHub", async () => {
    await manual("accepte");
    const { f } = fakeFetch({
      [`/repos/${REPO}`]: repoOk(),
      [`/repos/${REPO}/commits/main`]: json({ sha: HEAD.toUpperCase() }),
      ...compareWith([cleanFile]),
    });
    const r = await runAutoAudit(db, REPO, opts(f, { headSha: "main" }));
    expect(r.audit?.commitSha).toBe(HEAD);
  });

  it("jeton GITHUB_TOKEN transmis en en-tête Authorization", async () => {
    await manual("accepte");
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk(), ...compareWith([cleanFile]) });
    await runAutoAudit(db, REPO, opts(f, { token: "tok" }));
    const init = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });
});

describe("fetchDefaultBranchHead", () => {
  it("lit la branche par défaut puis son HEAD", async () => {
    const { f } = fakeFetch({ [`/repos/${REPO}`]: repoOk({ default_branch: "trunk" }), [`/repos/${REPO}/commits/trunk`]: json({ sha: HEAD }) });
    expect(await fetchDefaultBranchHead(REPO, { fetch: f, apiUrl: API, token: null })).toBe(HEAD);
  });
});

describe("notification Orqea", () => {
  it("désactivée sans les 3 variables", async () => {
    expect(orqeaAuditConfigFromEnv({ ORQEA_API_URL: "https://o.test", ORQEA_API_TOKEN: "t" })).toBeNull();
    const f = vi.fn();
    expect(await notifyOrqeaDisabled(REPO, [], { config: null, fetch: f as never })).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it("crée une carte avec les motifs, jeton en en-tête seulement ; un échec renvoie false sans lever", async () => {
    const cfg = orqeaAuditConfigFromEnv({ ORQEA_API_URL: "https://o.test/", ORQEA_API_TOKEN: "sekret", ORQEA_AUDIT_LIST_ID: "L1" });
    expect(cfg).toMatchObject({ listId: "L1", path: "/api/cards" });
    const f = vi.fn(async () => new Response("{}", { status: 201 }));
    const reasons = [{ code: "secret" as const, detail: "1 secret détecté" }];
    expect(await notifyOrqeaDisabled(REPO, reasons, { config: cfg, fetch: f as never })).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://o.test/api/cards");
    const body = JSON.parse(init.body as string);
    expect(body.title).toBe(auditCardTitle(REPO));
    expect(body.description).toContain("1 secret détecté");
    expect(init.body).not.toContain("sekret");
    expect(await notifyOrqeaDisabled(REPO, reasons, { config: cfg, fetch: (async () => { throw new Error("x"); }) as never })).toBe(false);
  });
});

