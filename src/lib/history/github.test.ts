// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { adminHistory, games, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { runAutoAudit } from "@/lib/github-audit/auto";
import { listHistory, SYSTEM_ACTORS } from "./index";
import { disableLinksForRepoWithHistory, importAuditWithHistory, setMemberGithubWithHistory, setOwnGithubPublicWithHistory } from "./github";
import { saveGameWithHistory } from "./content";

vi.mock("server-only", () => ({}));

let db: Awaited<ReturnType<typeof createTestDb>>;
const T0 = new Date("2026-12-10T10:00:00.000Z");
const erwann = { id: "u-erwann", name: "Erwann" };
const REPO = "kalyos-e2e/demo";
const DETAIL = "Cle AWS trouvee dans src/secret-config.ts ligne 42";

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: erwann.id, email: "erwann@x.test", name: "Erwann", passwordHash: "x", role: "owner", createdAt: T0 });
});

const all = async () => (await listHistory(db, {}, 1, 200)).items.reverse();

describe("profil GitHub des membres", () => {
  it("renseigné puis effacé : entrées « account » avec le login avant/après, sans e-mail", async () => {
    await setMemberGithubWithHistory(db, { actor: erwann }, erwann.id, { login: "ErwannL", verifiedAt: T0 });
    await setOwnGithubPublicWithHistory(db, { actor: erwann }, erwann.id, true);
    await setMemberGithubWithHistory(db, { actor: erwann }, erwann.id, null);
    const e = await all();
    expect(e.map((x) => [x.resourceType, x.action])).toEqual(Array(3).fill(["account", "update"]));
    const has = (k: string, v: unknown) => e.find((x) => x.after?.[k] === v);
    expect(has("githubUsername", "ErwannL")).toMatchObject({ actorId: erwann.id, resourceId: erwann.id, resourceLabel: "Erwann", before: { githubUsername: null } });
    expect(e.find((x) => x.before?.githubPublic === false && x.after?.githubPublic === true)).toBeTruthy();
    expect(e.find((x) => x.after?.githubUsername === null)).toMatchObject({ before: { githubUsername: "ErwannL", githubPublic: true }, after: { githubPublic: false } });
    expect(JSON.stringify(await db.select().from(adminHistory))).not.toMatch(/erwann@x\.test|passwordHash/);
  });
});

describe("liens GitHub des jeux", () => {
  const input = { name: "G", slug: "g", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", githubRepo: REPO, published: true };

  it("lien rendu public (jeu) puis désactivé par un refus : entrées « github_link »", async () => {
    const { gameSchema } = await import("@/lib/content/validation");
    const { game } = await saveGameWithHistory(db, erwann, gameSchema.parse(input));
    // Le lien public exige un audit accepté.
    await importAuditWithHistory(db, { actor: erwann }, JSON.stringify({ repo: REPO, auditedAt: "2026-12-09T10:00:00Z", commitSha: null, verdict: "accepte", reasons: [], report: "# OK" }), erwann.id);
    await saveGameWithHistory(db, erwann, gameSchema.parse({ ...input, id: game.id, githubLinkPublic: true }));
    const n = await disableLinksForRepoWithHistory(db, { actor: SYSTEM_ACTORS.github, via: "webhook" }, REPO.toUpperCase(), T0);
    expect(n).toBe(1);
    expect((await db.select().from(games).where(eq(games.id, game.id)))[0]!.githubLinkPublic).toBe(false);
    const links = (await all()).filter((x) => x.resourceType === "github_link");
    expect(links.map((x) => x.action).sort()).toEqual(["create", "update", "update"]);
    expect(links.find((x) => x.via === "admin" && x.action === "update")).toMatchObject({ before: { githubLinkPublic: false }, after: { githubLinkPublic: true } });
    expect(links.find((x) => x.via === "webhook")).toMatchObject({ actorId: null, actorName: "GitHub (webhook)", via: "webhook", resourceLabel: "G", before: { githubLinkPublic: true }, after: { githubLinkPublic: false } });
    // Une seconde désactivation n'a plus rien à changer.
    expect(await disableLinksForRepoWithHistory(db, { actor: erwann }, REPO)).toBe(0);
  });
});

describe("audits", () => {
  const json = JSON.stringify({
    repo: REPO, auditedAt: "2026-12-10T10:00:00Z", commitSha: null, verdict: "refuse",
    reasons: [{ code: "secret", detail: DETAIL }], report: `# Rapport\n${DETAIL}`,
  });

  it("import : une entrée « github_audit » avec verdict et codes, sans détail ni rapport", async () => {
    const audit = await importAuditWithHistory(db, { actor: erwann }, json, erwann.id);
    const e = (await all()).filter((x) => x.resourceType === "github_audit");
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ action: "import", resourceId: audit.id, resourceLabel: REPO, after: { repo: REPO, verdict: "refuse", reasonCodes: ["secret"] }, before: null });
    const raw = JSON.stringify(await db.select().from(adminHistory));
    expect(raw).not.toContain(DETAIL);
    expect(raw).not.toContain("secret-config");
    expect(raw).not.toContain("Rapport");
  });

  it("audit automatique refusé : entrée « create » par le webhook et lien désactivé, dans l'historique", async () => {
    await db.insert(games).values({
      id: "g1", slug: "g", name: "G", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233",
      githubRepo: REPO, githubLinkPublic: true, published: true, createdAt: T0, updatedAt: T0,
    } as never);
    const f = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    const r = await runAutoAudit(db, REPO, { headSha: "a".repeat(40), fetch: f, apiUrl: "https://api.test", token: null, notify: async () => {} });
    expect(r).toMatchObject({ verdict: "refuse", disabledGames: 1 });
    const e = await all();
    expect(e.map((x) => [x.resourceType, x.action, x.via, x.actorId]).sort()).toEqual([["github_audit", "create", "webhook", null], ["github_link", "update", "webhook", null]]);
    expect(e.find((x) => x.resourceType === "github_audit")!.after).toEqual({ repo: REPO, verdict: "refuse", reasonCodes: ["prive_ou_inaccessible"] });
    expect(JSON.stringify(e)).not.toContain("introuvable");
  });
});
