// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { games, users, type Role } from "@/db/schema";
import { saveGame } from "@/lib/content/games";
import { gameSchema } from "@/lib/content/validation";
import { listGithubAudits, recordAudit } from "@/lib/github-audit";

let role: Role = "editor";
const FORBIDDEN = new Error("FORBIDDEN");
const REDIRECT = new Error("REDIRECT");
const redirect = vi.fn(() => {
  throw REDIRECT;
});
vi.mock("@/lib/auth/guards", () => ({
  requireUser: async () => ({ id: "u", name: "Test", role, locale: "fr" }),
  requireRole: async (r: Role) => {
    if (role !== r) throw FORBIDDEN;
    return { id: "u", name: "Test", role, locale: "fr" };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
let db: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));

const { importAuditAction, relaunchAutoAuditAction } = await import("./actions");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const report = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ repo: "kalyos-e2e/demo", auditedAt: "2026-12-10T10:00:00Z", commitSha: null, verdict: "accepte", reasons: [], report: "# Fictif", ...o });

beforeEach(async () => {
  db = await createTestDb();
  role = "editor";
  redirect.mockClear();
  await db.insert(users).values({ id: "u", email: "o@x.test", name: "Owner", passwordHash: "x", role: "owner", createdAt: new Date() });
});

describe("importAuditAction", () => {
  it("un editor ne peut pas importer", async () => {
    await expect(importAuditAction({}, fd({ json: report() }))).rejects.toBe(FORBIDDEN);
    expect(await listGithubAudits(db)).toHaveLength(0);
  });

  it("l'owner importe et est redirigé vers le détail", async () => {
    role = "owner";
    await expect(importAuditAction({}, fd({ json: report() }))).rejects.toBe(REDIRECT);
    const [a] = await listGithubAudits(db);
    expect(a).toMatchObject({ repo: "kalyos-e2e/demo", trigger: "manuel", createdBy: "u" });
    expect(redirect).toHaveBeenCalledWith(`/admin/liens-github/${a!.id}`);
  });

  it("erreurs de saisie renvoyées sans rien enregistrer", async () => {
    role = "owner";
    expect((await importAuditAction({}, fd({ json: "{x" }))).error).toBeTruthy();
    expect((await importAuditAction({}, fd({ json: report({ repo: "nope" }) }))).error).toBeTruthy();
    expect((await importAuditAction({}, fd({ json: report(), orqeaCardUrl: "http://x.test" }))).error).toBeTruthy();
    expect((await importAuditAction({}, fd({ json: "" }))).error).toBeTruthy();
    expect(await listGithubAudits(db)).toHaveLength(0);
  });

  it("un refus importé décoche les jeux liés et le signale", async () => {
    role = "owner";
    await recordAudit(db, { repo: "kalyos-e2e/demo", verdict: "accepte", reasons: [], report: "", trigger: "manuel" });
    await saveGame(db, gameSchema.parse({ slug: "g", name: "G", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", githubRepo: "kalyos-e2e/demo", githubLinkPublic: "on" }));
    await expect(
      importAuditAction({}, fd({ json: report({ verdict: "refuse", reasons: [{ code: "faille", detail: "Injection" }] }) })),
    ).rejects.toBe(REDIRECT);
    expect((await db.select().from(games))[0]!.githubLinkPublic).toBe(false);
    expect(redirect).toHaveBeenCalledWith(expect.stringMatching(/\?desactives=1$/));
  });
});

describe("relaunchAutoAuditAction", () => {
  it("un editor ne peut pas relancer l'audit automatique", async () => {
    await expect(relaunchAutoAuditAction(fd({ id: "x" }))).rejects.toBe(FORBIDDEN);
  });
  it("l'owner : identifiant inconnu -> retour à la liste, GitHub injoignable -> message sans rien enregistrer", async () => {
    role = "owner";
    await expect(relaunchAutoAuditAction(fd({ id: "inconnu" }))).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenLastCalledWith("/admin/liens-github");
    const a = await recordAudit(db, { repo: "kalyos-e2e/demo", verdict: "accepte", reasons: [], report: "r", trigger: "manuel" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("réseau"); }));
    try {
      await expect(relaunchAutoAuditAction(fd({ id: a.id }))).rejects.toBe(REDIRECT);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(redirect).toHaveBeenLastCalledWith(`/admin/liens-github/${a.id}?auto=impossible`);
    expect(await listGithubAudits(db)).toHaveLength(1);
  });
});
