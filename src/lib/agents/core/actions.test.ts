// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { agentPendingActions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { ACTION_TTL_MS, createPendingAction, decidePendingAction } from "./actions";
import { openConversation } from "./journal";
import { actionTool, insertPlayer, makeAgent, NOW, player, resetTrace, staff, trace, visitor } from "./test-helpers";

let db: Awaited<ReturnType<typeof createTestDb>>;
let pid: string;
const agent = makeAgent();
beforeEach(async () => {
  db = await createTestDb();
  resetTrace();
  pid = await insertPlayer(db);
});

async function pending(who = player(pid), input: unknown = { name: "Nouveau" }, a = agent) {
  const { conversationId } = await openConversation(db, a, who, "fr", undefined, NOW);
  return createPendingAction(db, { agent: a, tool: actionTool, conversationId, input, summary: { title: "Renommer", lines: ["x"] }, now: NOW });
}
const status = async (id: string) => (await db.select().from(agentPendingActions).where(eq(agentPendingActions.id, id)))[0]!;
const decide = (actionId: string, decision: "confirm" | "cancel", principal = player(pid), now = NOW, a = agent) =>
  decidePendingAction(db, { agent: a, principal, actionId, decision, now });

describe("actions en attente", () => {
  it("création : statut pending, expiration à 15 minutes, aucune exécution", async () => {
    const a = await pending();
    expect(a.expiresAt.getTime() - NOW.getTime()).toBe(ACTION_TTL_MS);
    expect(await status(a.id)).toMatchObject({ status: "pending", tool: "renameThing", agent: "test" });
    expect(trace.runs).toEqual([]);
  });

  it("confirmation : exécute l'outil avec confirmed, enregistre confirmed et un résultat résumé", async () => {
    const a = await pending();
    expect(await decide(a.id, "confirm")).toEqual({ ok: true, status: "confirmed", message: "Renommé en Nouveau." });
    expect(trace.confirmedRuns).toBe(1);
    const row = await status(a.id);
    expect(row.status).toBe("confirmed");
    expect(row.decidedAt).not.toBeNull();
    expect(JSON.parse(row.result!)).toMatchObject({ ok: true, message: "Renommé en Nouveau." });
  });

  it("exécution unique : deux confirmations (même concurrentes) n'exécutent qu'une fois", async () => {
    const a = await pending();
    const [r1, r2] = await Promise.all([decide(a.id, "confirm"), decide(a.id, "confirm")]);
    expect(trace.confirmedRuns).toBe(1);
    expect([r1, r2].every((r) => r.ok)).toBe(true);
    await decide(a.id, "confirm");
    expect(trace.confirmedRuns).toBe(1);
  });

  it("annulation : cancelled, jamais exécutée, ni confirmable ensuite", async () => {
    const a = await pending();
    expect(await decide(a.id, "cancel")).toEqual({ ok: true, status: "cancelled" });
    expect(await decide(a.id, "confirm")).toEqual({ ok: true, status: "cancelled" });
    expect(trace.runs).toEqual([]);
  });

  it("refus pour un autre principal (joueur, visiteur, staff) ou un autre agent, sans exécution", async () => {
    const a = await pending();
    const other = await insertPlayer(db);
    for (const p of [player(other), visitor(), staff("u1")]) expect(await decide(a.id, "confirm", p)).toEqual({ ok: false, error: "not_found" });
    expect(await decide(a.id, "confirm", player(pid), NOW, makeAgent({ id: "autre" }))).toEqual({ ok: false, error: "not_found" });
    expect(await decide("inconnu", "confirm")).toEqual({ ok: false, error: "not_found" });
    expect(trace.runs).toEqual([]);
    expect((await status(a.id)).status).toBe("pending");
  });

  it("agent.allow est revérifié", async () => {
    const strict = makeAgent({ allow: () => false });
    const a = await pending(player(pid), { name: "x" }, strict);
    expect(await decide(a.id, "confirm", player(pid), NOW, strict)).toEqual({ ok: false, error: "forbidden" });
    expect(trace.runs).toEqual([]);
  });

  it("expiration : passé 15 minutes, l'action passe à expired et ne s'exécute pas", async () => {
    const a = await pending();
    const later = new Date(NOW.getTime() + ACTION_TTL_MS + 1);
    expect(await decide(a.id, "confirm", player(pid), later)).toEqual({ ok: true, status: "expired" });
    expect(await decide(a.id, "confirm", player(pid), NOW)).toEqual({ ok: true, status: "expired" });
    expect(trace.runs).toEqual([]);
  });

  it("l'accès et l'entrée sont revalidés à l'exécution : échec enregistré (failed)", async () => {
    const a = await pending(player(pid), { name: "" }); // entrée invalide stockée
    expect(await decide(a.id, "confirm")).toMatchObject({ ok: true, status: "failed" });
    expect(trace.runs).toEqual([]);
    expect(JSON.parse((await status(a.id)).result!)).toMatchObject({ ok: false, error: "invalid_input" });
  });
});
