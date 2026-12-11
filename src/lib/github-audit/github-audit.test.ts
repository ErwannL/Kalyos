// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { games } from "@/db/schema";
import { saveGame } from "@/lib/content/games";
import { GithubLinkRefusedError } from "@/lib/content/errors";
import { gameSchema } from "@/lib/content/validation";
import {
  AuditInputError,
  canShowRepoLink,
  disableLinksForRepo,
  getAudit,
  importAudit,
  latestAudit,
  listAuditsForRepo,
  listGithubAudits,
  parseReasons,
  recordAudit,
  repoUrl,
  type RecordAuditInput,
} from "./index";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

const accepted = (repo = "kalyos-e2e/demo"): RecordAuditInput => ({ repo, verdict: "accepte", reasons: [], report: "# OK", trigger: "manuel" });
const refused = (repo = "kalyos-e2e/demo"): RecordAuditInput => ({
  repo,
  verdict: "refuse",
  reasons: [{ code: "secret", detail: "Clé factice dans config" }],
  report: "# Refus",
  trigger: "manuel",
});
const t = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, n));

const game = (o: Record<string, unknown> = {}) =>
  gameSchema.parse({ slug: "g", name: "G", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", ...o });

describe("store", () => {
  it("insère un audit et le relit", async () => {
    const a = await recordAudit(db, { ...accepted("Kalyos-E2E/Demo"), commitSha: "a".repeat(40), orqeaCardUrl: "https://orqea.example/c/1" }, t(1));
    expect(a.repoKey).toBe("kalyos-e2e/demo");
    expect(a.repo).toBe("Kalyos-E2E/Demo");
    expect(await getAudit(db, a.id)).toMatchObject({ verdict: "accepte", orqeaCardUrl: "https://orqea.example/c/1" });
    expect(await getAudit(db, "inconnu")).toBeNull();
  });

  it("refuse les UPDATE et DELETE en SQL brut (ajout seul)", async () => {
    const a = await recordAudit(db, accepted());
    await expect(db.$client.execute({ sql: "UPDATE github_audits SET verdict = 'refuse' WHERE id = ?", args: [a.id] })).rejects.toThrow();
    await expect(db.$client.execute({ sql: "DELETE FROM github_audits WHERE id = ?", args: [a.id] })).rejects.toThrow();
    expect((await getAudit(db, a.id))?.verdict).toBe("accepte");
  });

  it("latestAudit : le plus récent, insensible à la casse, départage par id", async () => {
    await recordAudit(db, accepted(), t(1));
    const second = await recordAudit(db, refused("KALYOS-E2E/demo"), t(2));
    expect((await latestAudit(db, "Kalyos-E2E/DEMO"))?.id).toBe(second.id);
    expect(await latestAudit(db, "autre/repo")).toBeNull();
    const a = await recordAudit(db, accepted("x/y"), t(5));
    const b = await recordAudit(db, refused("x/y"), t(5));
    expect((await latestAudit(db, "x/y"))?.id).toBe([a.id, b.id].sort().at(-1));
  });

  it("listAuditsForRepo et listGithubAudits (motifs parsés, filtres)", async () => {
    await recordAudit(db, accepted("a/one"), t(1));
    await recordAudit(db, refused("a/one"), t(2));
    await recordAudit(db, accepted("b/two"), t(3));
    expect(await listAuditsForRepo(db, "A/ONE")).toHaveLength(2);
    const all = await listGithubAudits(db);
    expect(all).toHaveLength(3);
    expect(all[0]!.repo).toBe("b/two");
    const latest = await listGithubAudits(db, { latestOnly: true });
    expect(latest.map((x) => `${x.repo}:${x.verdict}`).sort()).toEqual(["a/one:refuse", "b/two:accepte"]);
    expect(latest.find((x) => x.repo === "a/one")!.reasons).toEqual([{ code: "secret", detail: "Clé factice dans config" }]);
    expect(await listGithubAudits(db, { verdict: "refuse" })).toHaveLength(1);
    expect(await listGithubAudits(db, { repo: "B/Two" })).toHaveLength(1);
    // dernier audit de a/one = refus, donc « accepté » en dernier seulement pour b/two
    expect((await listGithubAudits(db, { latestOnly: true, verdict: "accepte" })).map((x) => x.repo)).toEqual(["b/two"]);
  });

  it("cohérence verdict / motifs, repo, rapport, lien Orqea", async () => {
    await expect(recordAudit(db, { ...accepted(), reasons: refused().reasons })).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, { ...refused(), reasons: [] })).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, accepted("pas-un-repo"))).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, accepted("a/.."))).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, { ...accepted(), report: "x".repeat(200_001) })).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, { ...accepted(), orqeaCardUrl: "http://orqea.example/1" })).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, { ...accepted(), orqeaCardUrl: "javascript:alert(1)" })).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, { ...refused(), reasons: [{ code: "inconnu" as "secret", detail: "x" }] })).rejects.toThrow(AuditInputError);
    await expect(recordAudit(db, { ...refused(), reasons: [{ code: "secret", detail: "" }] })).rejects.toThrow(AuditInputError);
    expect(await listGithubAudits(db)).toHaveLength(0);
    expect((await recordAudit(db, { ...accepted(), orqeaCardUrl: "" })).orqeaCardUrl).toBeNull();
  });

  it("parseReasons tolère un JSON invalide", () => {
    expect(parseReasons("pas du json")).toEqual([]);
    expect(parseReasons('[{"code":"nope","detail":"x"}]')).toEqual([]);
    expect(parseReasons(null)).toEqual([]);
    expect(parseReasons('[{"code":"faille","detail":"x"}]')).toEqual([{ code: "faille", detail: "x" }]);
  });
});

describe("canShowRepoLink (table de vérité)", () => {
  type Last = { repo: string; verdict: "accepte" | "refuse" };
  const A: Last = { repo: "o/n", verdict: "accepte" };
  const R: Last = { repo: "o/n", verdict: "refuse" };
  const cases: [string, { githubRepo: string | null; githubLinkPublic: boolean }, Last | null, boolean][] = [
    ["tout vrai", { githubRepo: "o/n", githubLinkPublic: true }, A, true],
    ["casse différente", { githubRepo: "O/N", githubLinkPublic: true }, A, true],
    ["case décochée", { githubRepo: "o/n", githubLinkPublic: false }, A, false],
    ["repo nul", { githubRepo: null, githubLinkPublic: true }, A, false],
    ["pas d'audit", { githubRepo: "o/n", githubLinkPublic: true }, null, false],
    ["audit refusé", { githubRepo: "o/n", githubLinkPublic: true }, R, false],
    ["autre repo", { githubRepo: "o/autre", githubLinkPublic: true }, A, false],
    ["case décochée sans audit", { githubRepo: "o/n", githubLinkPublic: false }, null, false],
    ["case décochée, refusé", { githubRepo: "o/n", githubLinkPublic: false }, R, false],
    ["repo nul, décochée", { githubRepo: null, githubLinkPublic: false }, null, false],
  ];
  it.each(cases)("%s", (_n, g, a, expected) => expect(canShowRepoLink(g, a)).toBe(expected));
  it("repoUrl", () => expect(repoUrl("o/n")).toBe("https://github.com/o/n"));
});

describe("saveGame et lien public", () => {
  it("refusé sans audit, sans repo ; rien n'est enregistré", async () => {
    await expect(saveGame(db, game({ githubRepo: "o/n", githubLinkPublic: "on" }))).rejects.toBeInstanceOf(GithubLinkRefusedError);
    await expect(saveGame(db, game({ githubLinkPublic: "on" }))).rejects.toBeInstanceOf(GithubLinkRefusedError);
    expect(await db.select().from(games)).toHaveLength(0);
  });

  it("refusé avec un dernier audit refusé (motifs dans l'erreur)", async () => {
    await recordAudit(db, refused("o/n"));
    const err = await saveGame(db, game({ githubRepo: "O/N", githubLinkPublic: "on" })).catch((e) => e);
    expect(err).toBeInstanceOf(GithubLinkRefusedError);
    expect(err.reasons.map((r: { code: string }) => r.code)).toEqual(["secret"]);
  });

  it("accepté avec un audit accepté ; par défaut décoché", async () => {
    await recordAudit(db, accepted("o/n"));
    expect((await saveGame(db, game({ slug: "a", githubRepo: "o/n" }))).game.githubLinkPublic).toBe(false);
    const { game: g } = await saveGame(db, game({ slug: "b", githubRepo: "o/n", githubLinkPublic: "on" }));
    expect(g.githubLinkPublic).toBe(true);
  });

  it("repo modifié vers un repo non audité : refusé, ancien état conservé", async () => {
    await recordAudit(db, accepted("o/n"));
    const { game: g } = await saveGame(db, game({ githubRepo: "o/n", githubLinkPublic: "on" }));
    await expect(saveGame(db, game({ id: g.id, githubRepo: "o/autre", githubLinkPublic: "on" }))).rejects.toBeInstanceOf(GithubLinkRefusedError);
    const [row] = await db.select().from(games);
    expect(row!.githubRepo).toBe("o/n");
  });
});

describe("import", () => {
  const json = (o: Record<string, unknown> = {}) =>
    JSON.stringify({
      repo: "kalyos-e2e/demo",
      auditedAt: "2026-12-10T10:00:00Z",
      commitSha: "b".repeat(40),
      verdict: "accepte",
      reasons: [],
      report: "# Rapport fictif",
      ...o,
    });

  it("JSON valide -> audit manuel", async () => {
    const a = await importAudit(db, json({ urgent: false, toConfirm: ["x"] }), null, { orqeaCardUrl: "https://orqea.example/c" });
    expect(a).toMatchObject({ trigger: "manuel", verdict: "accepte", commitSha: "b".repeat(40), orqeaCardUrl: "https://orqea.example/c" });
    expect((await importAudit(db, json({ commitSha: null }), null)).commitSha).toBeNull();
  });

  it("refuse : code inconnu, repo invalide, JSON invalide, incohérence, sha invalide", async () => {
    const bad = (o: Record<string, unknown>) => expect(importAudit(db, json(o), null)).rejects.toThrow(AuditInputError);
    await bad({ verdict: "refuse", reasons: [{ code: "inconnu", detail: "x" }] });
    await bad({ repo: "pas-un-repo" });
    await bad({ verdict: "refuse", reasons: [] });
    await bad({ commitSha: "xyz" });
    await bad({ auditedAt: "hier" });
    await expect(importAudit(db, "{pas du json", null)).rejects.toThrow(AuditInputError);
    expect(await listGithubAudits(db)).toHaveLength(0);
  });

  it("un refus importé décoche les jeux liés (insensible à la casse)", async () => {
    await recordAudit(db, accepted("kalyos-e2e/demo"), t(1));
    await saveGame(db, game({ slug: "a", githubRepo: "Kalyos-E2E/Demo", githubLinkPublic: "on" }));
    await saveGame(db, game({ slug: "b", githubRepo: "autre/repo" }));
    const a = await importAudit(db, json({ verdict: "refuse", reasons: [{ code: "licence_absente", detail: "Pas de LICENSE" }] }), null);
    expect(await disableLinksForRepo(db, a.repo)).toBe(1);
    const rows = await db.select().from(games);
    expect(rows.every((r) => r.githubLinkPublic === false)).toBe(true);
    expect(await disableLinksForRepo(db, a.repo)).toBe(0);
  });
});
