import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { createTestDb } from "@/db/test-db";
import { onboardingProgress } from "@/db/schema";
import { EVAL_NOW, seedAdminEvalFixtures, STAFF } from "../eval/fixtures";
import { getOnboardingStats } from "./onboarding";

let db: Awaited<ReturnType<typeof createTestDb>>;
const ctx = () => ({ db, principal: { kind: "staff" as const, userId: STAFF.akan.id, role: STAFF.akan.role, name: STAFF.akan.name }, lang: "fr" as const, now: EVAL_NOW, confirmed: false });

beforeEach(async () => {
  db = await createTestDb();
});

describe("getOnboardingStats (outil admin)", () => {
  it("taux de fin en % et étape la plus abandonnée, sans donnée de compte", async () => {
    await seedAdminEvalFixtures(db);
    const at = new Date("2026-12-09T10:00:00Z");
    const row = (id: string, userId: string, status: "completed" | "skipped" | "in-progress" | "paused", stepId: string) => ({ id, userId, tour: "admin" as const, status, stepId, startedAt: at, updatedAt: at });
    await db.insert(onboardingProgress).values([
      row("o1", STAFF.erwann.id, "completed", "admin-history"),
      row("o2", STAFF.akan.id, "skipped", "admin-agent"),
      row("o3", STAFF.pierre.id, "paused", "admin-agent"),
    ]);
    const r = await getOnboardingStats.run(getOnboardingStats.input.parse({ tour: "admin", period: "this_month" }), ctx());
    const data = r.data as { period: string; tours: Array<Record<string, unknown>> };
    expect(data.tours).toHaveLength(1);
    expect(data.tours[0]).toMatchObject({ tour: "admin", started: 3, completed: 1, skipped: 1, completionRatePct: 33.3, mostAbandonedStep: { stepId: "admin-agent", count: 2 } });
    expect(data.period).toMatch(/2026-12/);
    expect(JSON.stringify(r)).not.toMatch(/u-erwann|u-akan|u-pierre|@/);
  });

  it("refuse un principal non staff", async () => {
    await expect(getOnboardingStats.run(getOnboardingStats.input.parse({}), { ...ctx(), principal: { kind: "visitor", visitorId: "v" } })).rejects.toThrow("forbidden");
  });
});
