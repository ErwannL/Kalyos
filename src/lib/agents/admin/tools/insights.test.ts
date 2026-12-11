import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { createTestDb } from "@/db/test-db";
import { EVAL_NOW, PLAYER_EMAIL, seedAdminEvalFixtures, STAFF } from "../eval/fixtures";
import { getAgentInsights, redactPersonal } from "./insights";

let db: Awaited<ReturnType<typeof createTestDb>>;
const ctx = () => ({ db, principal: { kind: "staff" as const, userId: STAFF.akan.id, role: STAFF.akan.role, name: STAFF.akan.name }, lang: "fr" as const, now: EVAL_NOW, confirmed: false });

beforeEach(async () => {
  db = await createTestDb();
  await seedAdminEvalFixtures(db);
});

describe("getAgentInsights", () => {
  it("questions regroupées et comptées, avis, période exacte ; adresses et numéros masqués", async () => {
    const r = await getAgentInsights.run(getAgentInsights.input.parse({ agent: "user", period: "last_7_days" }), ctx());
    const data = r.data as { period: string; questions: Array<{ question: string; count: number }>; feedback: { down: number } };
    expect(data.period).toBeTruthy();
    expect(data.questions[0]).toEqual({ question: "Quand sort Ascendrya ?", count: 2 });
    expect(data.feedback.down).toBe(1);
    const text = JSON.stringify(r);
    expect(text).not.toContain(PLAYER_EMAIL);
    expect(text).not.toMatch(/06 12 34 56 78/);
    expect(text).toContain("[e-mail masqué]");
  });

  it("refuse un principal non staff", async () => {
    await expect(getAgentInsights.run(getAgentInsights.input.parse({}), { ...ctx(), principal: { kind: "visitor", visitorId: "v" } })).rejects.toThrow("forbidden");
  });

  it("redactPersonal garde le reste du texte", () => {
    expect(redactPersonal("écrire à a.b+c@exemple.fr ou au +33 6 12 34 56 78, version 1.3")).toBe("écrire à [e-mail masqué] ou au [numéro masqué], version 1.3");
  });
});
