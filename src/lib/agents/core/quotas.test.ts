// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { agentUsageDaily } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { agentLimits, checkDailyCap, checkRateLimit, recordUsage, retentionDays } from "./quotas";
import { makeAgent, NOW, player, visitor } from "./test-helpers";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

describe("limites", () => {
  it("valeurs par défaut, environnement, puis agent.limits", () => {
    expect(agentLimits({}, {})).toEqual({ messagesPerHour: 20, dailyCostCapUsd: 2, maxToolRounds: 6, maxOutputTokens: 2048 });
    expect(agentLimits({}, { AGENT_MESSAGES_PER_HOUR: "5", AGENT_DAILY_COST_CAP_USD: "0.5", AGENT_MAX_TOOL_ROUNDS: "3", AGENT_MAX_OUTPUT_TOKENS: "1000" })).toEqual({
      messagesPerHour: 5,
      dailyCostCapUsd: 0.5,
      maxToolRounds: 3,
      maxOutputTokens: 1000,
    });
    expect(agentLimits({ limits: { messagesPerHour: 60 } }, { AGENT_MESSAGES_PER_HOUR: "5" }).messagesPerHour).toBe(60);
    expect(agentLimits({}, { AGENT_MESSAGES_PER_HOUR: "abc" }).messagesPerHour).toBe(20);
    expect(retentionDays({})).toBe(30);
    expect(retentionDays({ AGENT_LOG_RETENTION_DAYS: "7" })).toBe(7);
  });
});

describe("checkRateLimit", () => {
  it("limite horaire par personne, avec retryAfter, puis nouvelle fenêtre", async () => {
    const agent = makeAgent({ limits: { messagesPerHour: 3 } });
    for (let i = 0; i < 3; i++) expect(await checkRateLimit(db, agent, visitor("v1"), null, NOW)).toEqual({ ok: true });
    const blocked = await checkRateLimit(db, agent, visitor("v1"), null, NOW);
    expect(blocked).toMatchObject({ ok: false });
    expect(blocked.ok === false && blocked.retryAfter).toBeGreaterThan(0);
    // Une autre personne n'est pas touchée ; une heure plus tard, la fenêtre est neuve.
    expect(await checkRateLimit(db, agent, player("p1"), null, NOW)).toEqual({ ok: true });
    expect(await checkRateLimit(db, agent, visitor("v1"), null, new Date(NOW.getTime() + 3_600_001))).toEqual({ ok: true });
  });

  it("limite par IP quand elle est connue, partagée entre personnes", async () => {
    const agent = makeAgent();
    const env = { AGENT_MESSAGES_PER_HOUR_IP: "2" };
    expect((await checkRateLimit(db, agent, visitor("a"), "1.2.3.4", NOW, env)).ok).toBe(true);
    expect((await checkRateLimit(db, agent, visitor("b"), "1.2.3.4", NOW, env)).ok).toBe(true);
    expect((await checkRateLimit(db, agent, visitor("c"), "1.2.3.4", NOW, env)).ok).toBe(false);
    expect((await checkRateLimit(db, agent, visitor("d"), null, NOW, env)).ok).toBe(true);
  });

  it("clés par agent : un agent n'épuise pas l'autre", async () => {
    const a = makeAgent({ id: "a", limits: { messagesPerHour: 1 } });
    const b = makeAgent({ id: "b", limits: { messagesPerHour: 1 } });
    expect((await checkRateLimit(db, a, visitor("v"), null, NOW)).ok).toBe(true);
    expect((await checkRateLimit(db, b, visitor("v"), null, NOW)).ok).toBe(true);
    expect((await checkRateLimit(db, a, visitor("v"), null, NOW)).ok).toBe(false);
  });
});

describe("plafond quotidien", () => {
  it("recordUsage cumule messages, tokens et coût (upsert) ; le plafond bloque une fois atteint", async () => {
    const agent = makeAgent({ limits: { dailyCostCapUsd: 1 } });
    expect(await checkDailyCap(db, agent, NOW)).toMatchObject({ ok: true, usedMicroUsd: 0, capMicroUsd: 1_000_000 });
    await recordUsage(db, "test", { inputTokens: 100, outputTokens: 10, costMicroUsd: 400_000 }, NOW);
    await recordUsage(db, "test", { inputTokens: 50, outputTokens: 5, costMicroUsd: 300_000 }, NOW);
    const [row] = await db.select().from(agentUsageDaily);
    expect(row).toMatchObject({ agent: "test", day: "2026-12-11", messages: 2, inputTokens: 150, outputTokens: 15, costMicroUsd: 700_000 });
    expect((await checkDailyCap(db, agent, NOW)).ok).toBe(true);
    await recordUsage(db, "test", { inputTokens: 1, outputTokens: 1, costMicroUsd: 300_000 }, NOW);
    expect((await checkDailyCap(db, agent, NOW)).ok).toBe(false);
    // Autre jour UTC ou autre agent : compteur à zéro.
    expect((await checkDailyCap(db, agent, new Date("2026-12-12T00:00:01Z"))).ok).toBe(true);
    expect((await checkDailyCap(db, makeAgent({ id: "other", limits: { dailyCostCapUsd: 1 } }), NOW)).ok).toBe(true);
  });

  it("unicité (agent, jour)", async () => {
    await recordUsage(db, "x", { inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, NOW);
    await expect(db.run(sql`insert into agent_usage_daily (agent, day) values ('x', '2026-12-11')`)).rejects.toThrow();
  });
});
