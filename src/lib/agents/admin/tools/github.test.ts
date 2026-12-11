import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { createTestDb } from "@/db/test-db";
import { recordAudit } from "@/lib/github-audit";
import { EVAL_NOW, STAFF } from "../eval/fixtures";
import { getGithubAudits } from "./github";

let db: Awaited<ReturnType<typeof createTestDb>>;
const ctx = () => ({ db, principal: { kind: "staff" as const, userId: STAFF.akan.id, role: STAFF.akan.role, name: STAFF.akan.name }, lang: "fr" as const, now: EVAL_NOW, confirmed: false });
const REPORT = "RAPPORT-DETAILLE fichier .env ligne 3";

beforeEach(async () => {
  db = await createTestDb();
  await recordAudit(db, { repo: "ErwannL/idleproject", verdict: "accepte", reasons: [], report: REPORT, trigger: "manuel" }, new Date("2026-12-08T10:00:00Z"));
  await recordAudit(db, { repo: "ErwannL/idleproject", verdict: "refuse", reasons: [{ code: "secret", detail: "1 secret détecté. Valeurs non reproduites." }], report: REPORT, trigger: "manuel" }, new Date("2026-12-09T10:00:00Z"));
});

describe("getGithubAudits (outil admin)", () => {
  it("dernier audit par repo, motifs courts, lien admin, jamais le rapport détaillé", async () => {
    const r = await getGithubAudits.run(getGithubAudits.input.parse({}), ctx());
    const data = r.data as { total: number; audits: Array<{ repo: string; verdict: string; reasons: Array<{ code: string }>; adminUrl: string }> };
    expect(data.total).toBe(1);
    expect(data.audits[0]).toMatchObject({ repo: "ErwannL/idleproject", verdict: "refuse", reasons: [{ code: "secret" }] });
    expect(data.audits[0]!.adminUrl).toMatch(/^\/admin\/liens-github\//);
    expect(JSON.stringify(r)).not.toContain("RAPPORT-DETAILLE");
  });

  it("tout l'historique avec latestOnly=false ; refuse un principal non staff", async () => {
    const r = await getGithubAudits.run(getGithubAudits.input.parse({ latestOnly: false }), ctx());
    expect((r.data as { total: number }).total).toBe(2);
    await expect(getGithubAudits.run(getGithubAudits.input.parse({}), { ...ctx(), principal: { kind: "visitor", visitorId: "v" } })).rejects.toThrow("forbidden");
  });
});
