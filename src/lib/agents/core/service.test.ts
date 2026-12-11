// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { agentConversations, agentMessages, agentPendingActions, agentUsageDaily } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { createScriptedDriver } from "./drivers/scripted";
import { appendMessage, openConversation } from "./journal";
import type { AgentEvent } from "./protocol";
import { chat, decideAction, deleteConversation, feedback, getConversation, newConversation, type ServiceDeps } from "./service";
import { insertPlayer, insertUser, makeAgent, NOW, player, readSse, resetTrace, staff, trace, visitor } from "./test-helpers";
import type { ModelDriver, ScriptedBrain } from "./types";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
  resetTrace();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const brain: ScriptedBrain = ({ round, results, question }) =>
  round === 0 ? { say: "Je cherche. ", call: [{ name: "lookupPage", input: { query: question.slice(0, 20) } }] } : { say: `Trouvé ${results.length} résultat.` };

function deps(over: Partial<ServiceDeps> = {}, b: ScriptedBrain = brain): ServiceDeps {
  return {
    db,
    principal: visitor("v1"),
    ip: null,
    sameOrigin: true,
    now: NOW,
    driver: ({ lang, principal }) => createScriptedDriver(b, { lang, principal }),
    ...over,
  };
}
const body = (over: Record<string, unknown> = {}) => ({ message: "Quoi de neuf ?", lang: "fr", ...over });
const agent = makeAgent();

async function streamOf(r: Awaited<ReturnType<typeof chat>>): Promise<AgentEvent[]> {
  if (r.kind !== "stream") throw new Error(`pas de flux : ${JSON.stringify(r)}`);
  return readSse(r.stream);
}

describe("chat : refus avant tout appel au modèle", () => {
  const spyDriver = () => {
    const streamTurn = vi.fn();
    return { driver: { name: "scripted", streamTurn } as unknown as ModelDriver, streamTurn };
  };

  it("origine refusée : 403", async () => {
    const { driver, streamTurn } = spyDriver();
    const r = await chat(deps({ sameOrigin: false, driver }), agent, body());
    expect(r).toMatchObject({ kind: "error", status: 403 });
    expect(streamTurn).not.toHaveBeenCalled();
    expect(await db.select().from(agentConversations)).toHaveLength(0);
  });

  it.each([undefined, null, "texte", {}, { message: "", lang: "fr" }, { message: "   ", lang: "fr" }, { message: "x".repeat(2001), lang: "fr" }, { message: "a", lang: "de" }, { message: 3, lang: "fr" }])(
    "corps invalide %j : 400",
    async (raw) => {
      const { driver, streamTurn } = spyDriver();
      expect(await chat(deps({ driver }), agent, raw)).toMatchObject({ kind: "error", status: 400, body: { error: { code: "invalid" } } });
      expect(streamTurn).not.toHaveBeenCalled();
    },
  );

  it("agent staff sans session : 401 AVANT tout appel au pilote (ou même sa construction)", async () => {
    const driverFactory = vi.fn();
    const staffAgent = makeAgent({ id: "admin", audience: "staff", allow: (p) => p.kind === "staff" });
    const r = await chat(deps({ principal: null, driver: driverFactory }), staffAgent, body());
    expect(r).toMatchObject({ kind: "error", status: 401, body: { error: { code: "unauthorized" } } });
    expect(driverFactory).not.toHaveBeenCalled();
  });

  it("principal refusé par agent.allow : 403", async () => {
    const staffAgent = makeAgent({ id: "admin", audience: "staff", allow: (p) => p.kind === "staff" && p.role === "owner" });
    expect(await chat(deps({ principal: staff("u1", "editor") }), staffAgent, body())).toMatchObject({ kind: "error", status: 403 });
  });

  it("non configuré : 503", async () => {
    expect(await chat(deps({ driver: null }), agent, body())).toMatchObject({ kind: "error", status: 503, body: { error: { code: "not_configured" } } });
    expect(await chat(deps({ driver: () => null }), agent, body())).toMatchObject({ status: 503 });
  });

  it("limite horaire : 429 avec retryAfter, aucun appel au modèle", async () => {
    const limited = makeAgent({ limits: { messagesPerHour: 2 } });
    for (let i = 0; i < 2; i++) await streamOf(await chat(deps(), limited, body()));
    const { driver, streamTurn } = spyDriver();
    const r = await chat(deps({ driver }), limited, body());
    expect(r).toMatchObject({ kind: "error", status: 429, body: { error: { code: "rate_limited", retryAfter: expect.any(Number) } } });
    expect(streamTurn).not.toHaveBeenCalled();
  });

  it("plafond quotidien : 429 quota_daily, aucun appel au modèle", async () => {
    const capped = makeAgent({ limits: { dailyCostCapUsd: 0.001 } });
    await db.insert(agentUsageDaily).values({ agent: "test", day: "2026-12-11", messages: 1, inputTokens: 1, outputTokens: 1, costMicroUsd: 1000 });
    const { driver, streamTurn } = spyDriver();
    const r = await chat(deps({ driver }), capped, body());
    expect(r).toMatchObject({ kind: "error", status: 429, body: { error: { code: "quota_daily" } } });
    expect(streamTurn).not.toHaveBeenCalled();
    expect(await db.select().from(agentConversations)).toHaveLength(0);
  });

  it("les messages d'erreur suivent la langue annoncée", async () => {
    const r = await chat(deps({ driver: null }), agent, body({ lang: "en" }));
    expect(r.kind === "error" && r.body.error.message).toMatch(/not available/);
  });
});

describe("chat : flux nominal", () => {
  it("meta, texte, outil, sources, done ; journal et usage écrits", async () => {
    const events = await streamOf(await chat(deps(), agent, body()));
    expect(events[0]).toMatchObject({ type: "meta" });
    expect(events.map((e) => e.type)).toEqual(["meta", "text", "tool", "tool", "text", "sources", "done"]);
    expect(events.at(-1)).toEqual({ type: "done", outcome: "answer" });
    const meta = events[0] as Extract<AgentEvent, { type: "meta" }>;

    const msgs = await db.select().from(agentMessages).orderBy(agentMessages.createdAt);
    expect(msgs.map((m) => m.role).sort()).toEqual(["assistant", "user"]);
    const assistant = msgs.find((m) => m.role === "assistant")!;
    expect(assistant.id).toBe(meta.messageId);
    expect(assistant.conversationId).toBe(meta.conversationId);
    expect(assistant.content).toBe("Je cherche. Trouvé 1 résultat.");
    expect(assistant.content).toContain("Trouvé 1 résultat.");
    expect(JSON.parse(assistant.tools)).toEqual(["lookupPage"]);
    expect(JSON.parse(assistant.sources)).toHaveLength(1);
    expect(assistant).toMatchObject({ model: "scripted", outcome: "answer" });
    expect(assistant.inputTokens).toBeGreaterThan(0);
    expect(msgs.find((m) => m.role === "user")!.content).toBe("Quoi de neuf ?");

    const [usage] = await db.select().from(agentUsageDaily);
    expect(usage).toMatchObject({ agent: "test", day: "2026-12-11", messages: 1 });
    expect(usage!.costMicroUsd).toBeGreaterThan(0);
  });

  it("le message de l'utilisateur est journalisé AVANT l'appel au modèle", async () => {
    let seenAtCall: string[] = [];
    const driver: ModelDriver = {
      name: "scripted",
      async streamTurn() {
        seenAtCall = (await db.select().from(agentMessages)).map((m) => m.role);
        throw new Error("panne");
      },
    };
    const events = await streamOf(await chat(deps({ driver }), agent, body()));
    expect(seenAtCall).toEqual(["user"]);
    expect(events.map((e) => e.type)).toEqual(["meta", "error", "done"]);
    expect(events.at(-1)).toEqual({ type: "done", outcome: "error" });
    expect(events.find((e) => e.type === "error")).toMatchObject({ code: "model_error" });
    const assistant = (await db.select().from(agentMessages).where(eq(agentMessages.role, "assistant")))[0]!;
    expect(assistant.outcome).toBe("error");
  });

  it("le client coupe le flux : la réponse et l'usage sont quand même journalisés", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const driver: ModelDriver = {
      name: "scripted",
      async streamTurn(_req, onText) {
        onText("Début");
        await gate;
        onText(" et fin");
        return { content: [{ type: "text", text: "Début et fin", citations: null }], stopReason: "end_turn", usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 }, model: "claude-haiku-5-5" };
      },
    };
    const r = await chat(deps({ driver }), agent, body());
    if (r.kind !== "stream") throw new Error("flux attendu");
    const reader = r.stream.getReader();
    await reader.read(); // meta
    await reader.cancel(); // le client s'en va
    release();
    await vi.waitFor(async () => {
      expect(await db.select().from(agentUsageDaily)).toHaveLength(1);
    });
    const assistant = (await db.select().from(agentMessages).where(eq(agentMessages.role, "assistant")))[0]!;
    expect(assistant.content).toContain("Début");
  });

  it("reprend la conversation, transmet l'historique au modèle ; ignore celle d'un autre", async () => {
    const e1 = await streamOf(await chat(deps(), agent, body({ message: "Première" })));
    const conversationId = (e1[0] as Extract<AgentEvent, { type: "meta" }>).conversationId;
    const seen: Array<string | unknown> = [];
    const driver: ModelDriver = {
      name: "scripted",
      async streamTurn(req) {
        seen.push(req.messages.map((m) => m.content));
        return { content: [{ type: "text", text: "ok", citations: null }], stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }, model: "x" };
      },
    };
    const e2 = await streamOf(await chat(deps({ driver }), agent, body({ message: "Seconde", conversationId })));
    expect((e2[0] as Extract<AgentEvent, { type: "meta" }>).conversationId).toBe(conversationId);
    expect(JSON.stringify(seen[0])).toContain("Première");
    expect((seen[0] as unknown[]).at(-1)).toBe("Seconde");

    const e3 = await streamOf(await chat(deps({ driver, principal: visitor("autre") }), agent, body({ message: "Pirate", conversationId })));
    expect((e3[0] as Extract<AgentEvent, { type: "meta" }>).conversationId).not.toBe(conversationId);
    expect(JSON.stringify(seen[1])).not.toContain("Première");
  });

  it("outil d'action : carte de confirmation émise, puis decideAction exécute une seule fois", async () => {
    const pid = await insertPlayer(db);
    const actBrain: ScriptedBrain = ({ round }) => (round === 0 ? { call: [{ name: "renameThing", input: { name: "Zeta" } }] } : { say: "À valider." });
    const d = deps({ principal: player(pid) }, actBrain);
    const events = await streamOf(await chat(d, agent, body()));
    const card = events.find((e) => e.type === "card") as Extract<AgentEvent, { type: "card" }>;
    expect(card.card).toMatchObject({ type: "confirmation", title: "Renommer" });
    expect(trace.runs).toEqual([]);
    const actionId = (card.card as { actionId: string }).actionId;

    expect(await decideAction(deps({ principal: player(await insertPlayer(db)) }), agent, actionId, { decision: "confirm" })).toMatchObject({ kind: "error", status: 404 });
    expect(await decideAction(deps({ principal: player(pid), sameOrigin: false }), agent, actionId, { decision: "confirm" })).toMatchObject({ kind: "error", status: 403 });
    expect(await decideAction(d, agent, actionId, { decision: "bof" })).toMatchObject({ kind: "error", status: 400 });
    const ok = await decideAction(d, agent, actionId, { decision: "confirm" });
    expect(ok).toMatchObject({ kind: "json", status: 200, body: { status: "confirmed", message: "Renommé en Zeta." } });
    await decideAction(d, agent, actionId, { decision: "confirm" });
    expect(trace.confirmedRuns).toBe(1);
    expect((await db.select().from(agentPendingActions))[0]!.status).toBe("confirmed");
  });
});

describe("autres routes du service", () => {
  it("conversation : GET (la sienne seulement), POST (nouvelle), DELETE (id puis all)", async () => {
    expect(await getConversation(deps({ principal: null }), agent)).toMatchObject({ kind: "json", body: { conversation: null, retentionDays: 30 } });
    expect(await getConversation(deps({ principal: null }), makeAgent({ audience: "staff" }))).toMatchObject({ kind: "error", status: 401 });

    const e = await streamOf(await chat(deps(), agent, body()));
    const conversationId = (e[0] as Extract<AgentEvent, { type: "meta" }>).conversationId;
    const mine = await getConversation(deps(), agent);
    expect(mine.kind === "json" && mine.body.conversation?.id).toBe(conversationId);
    expect(mine.kind === "json" && mine.body.conversation?.messages).toHaveLength(2);
    const theirs = await getConversation(deps({ principal: visitor("v2") }), agent);
    expect(theirs.kind === "json" && theirs.body.conversation).toBeNull();

    const created = await newConversation(deps(), agent);
    expect(created.kind === "json" && created.body.conversationId).toBeTruthy();
    expect(await newConversation(deps({ sameOrigin: false }), agent)).toMatchObject({ status: 403 });

    // Un autre visiteur ne supprime rien ; le propriétaire supprime.
    await deleteConversation(deps({ principal: visitor("v2") }), agent, { id: conversationId });
    expect(await db.select().from(agentConversations).where(eq(agentConversations.id, conversationId))).toHaveLength(1);
    expect(await deleteConversation(deps({ sameOrigin: false }), agent, { id: conversationId })).toMatchObject({ status: 403 });
    expect(await deleteConversation(deps(), agent, {})).toMatchObject({ status: 400 });
    expect(await deleteConversation(deps(), agent, { id: conversationId })).toEqual({ kind: "empty", status: 204 });
    expect(await db.select().from(agentConversations).where(eq(agentConversations.id, conversationId))).toHaveLength(0);
    expect(await deleteConversation(deps(), agent, { all: true })).toEqual({ kind: "empty", status: 204 });
    expect(await db.select().from(agentConversations)).toHaveLength(0);
  });

  it("feedback : le propriétaire seulement, corps validé", async () => {
    const uid = await insertUser(db);
    const { conversationId } = await openConversation(db, agent, visitor("v1"), "fr", undefined, NOW);
    const id = await appendMessage(db, { conversationId, role: "assistant", content: "r", now: NOW });
    expect(await feedback(deps({ principal: visitor("v2") }), agent, { messageId: id, value: 1 })).toMatchObject({ kind: "error", status: 404 });
    expect(await feedback(deps({ principal: staff(uid) }), agent, { messageId: id, value: 1 })).toMatchObject({ status: 404 });
    expect(await feedback(deps(), agent, { messageId: id, value: 2 })).toMatchObject({ status: 400 });
    expect(await feedback(deps({ sameOrigin: false }), agent, { messageId: id, value: 1 })).toMatchObject({ status: 403 });
    expect(await feedback(deps(), agent, { messageId: id, value: -1 })).toEqual({ kind: "empty", status: 204 });
    expect((await db.select().from(agentMessages).where(eq(agentMessages.id, id)))[0]!.feedback).toBe(-1);
  });
});
