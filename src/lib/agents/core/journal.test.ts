// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { agentConversations, agentMessages, agentPendingActions, players } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { createPendingAction } from "./actions";
import {
  appendMessage,
  deleteAllConversations,
  deleteConversation,
  feedbackSummary,
  lastAnswerHitLimit,
  latestConversation,
  loadHistory,
  openConversation,
  purgeExpiredConversations,
  setFeedback,
  topQuestions,
} from "./journal";
import { insertPlayer, insertUser, NOW, player, staff, visitor } from "./test-helpers";

let db: Awaited<ReturnType<typeof createTestDb>>;
const agent = { id: "test" };
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
beforeEach(async () => {
  db = await createTestDb();
});

async function talk(who: Parameters<typeof openConversation>[2], q: string, a: string, now = NOW, agentId = "test") {
  const { conversationId } = await openConversation(db, { id: agentId }, who, "fr", undefined, now);
  await appendMessage(db, { conversationId, role: "user", content: q, now });
  const answerId = await appendMessage(db, { conversationId, role: "assistant", content: a, now });
  return { conversationId, answerId };
}

describe("migration", () => {
  it("les 4 tables existent après createTestDb()", async () => {
    const rows = await db.$client.execute("select name from sqlite_master where type='table' and name like 'agent_%' order by name");
    expect(rows.rows.map((r) => r.name)).toEqual(["agent_conversations", "agent_messages", "agent_pending_actions", "agent_usage_daily"]);
  });
});

describe("conversations : propriétaire et agent", () => {
  it("reprend la conversation du principal, sinon en crée une", async () => {
    const a = await openConversation(db, agent, visitor("v1"), "fr", undefined, NOW);
    expect(a.created).toBe(true);
    const again = await openConversation(db, agent, visitor("v1"), "fr", a.conversationId, NOW);
    expect(again).toEqual({ conversationId: a.conversationId, created: false });
  });

  it("un principal ne reprend JAMAIS la conversation d'un autre (ni d'un autre agent) : une nouvelle est créée", async () => {
    const pid = await insertPlayer(db);
    const uid = await insertUser(db);
    const mineV = await openConversation(db, agent, visitor("v1"), "fr", undefined, NOW);
    for (const other of [visitor("v2"), player(pid), staff(uid)]) {
      const r = await openConversation(db, agent, other, "fr", mineV.conversationId, NOW);
      expect(r.created).toBe(true);
      expect(r.conversationId).not.toBe(mineV.conversationId);
    }
    const otherAgent = await openConversation(db, { id: "autre" }, visitor("v1"), "fr", mineV.conversationId, NOW);
    expect(otherAgent.created).toBe(true);
  });

  it("exactement un propriétaire renseigné", async () => {
    const pid = await insertPlayer(db);
    const uid = await insertUser(db);
    for (const p of [visitor("v"), player(pid), staff(uid)]) await openConversation(db, agent, p, "fr", undefined, NOW);
    const rows = await db.select().from(agentConversations);
    for (const r of rows) expect([r.playerId, r.userId, r.visitorId].filter((x) => x !== null)).toHaveLength(1);
  });

  it("lecture : seulement ses messages, dans l'ordre, avec sources et avis", async () => {
    const mine = await talk(visitor("v1"), "Salut", "Bonjour");
    await talk(visitor("v2"), "Secret de v2", "Réponse à v2");
    const conv = await latestConversation(db, agent, visitor("v1"));
    expect(conv!.id).toBe(mine.conversationId);
    expect(conv!.messages.map((m) => [m.role, m.content])).toEqual([["user", "Salut"], ["assistant", "Bonjour"]]);
    expect(JSON.stringify(conv)).not.toContain("v2");
    expect(await latestConversation(db, agent, visitor("inconnu"))).toBeNull();
    expect(await latestConversation(db, { id: "autre" }, visitor("v1"))).toBeNull();
  });

  it("historique : texte seul, chronologique, limité, ne commence pas par une réponse", async () => {
    const { conversationId } = await openConversation(db, agent, visitor("v1"), "fr", undefined, NOW);
    for (let i = 1; i <= 8; i++) {
      await appendMessage(db, { conversationId, role: "user", content: `q${i}`, now: NOW });
      await appendMessage(db, { conversationId, role: "assistant", content: `r${i}`, now: NOW });
    }
    const h = await loadHistory(db, conversationId);
    expect(h).toHaveLength(12);
    expect(h[0]).toEqual({ role: "user", content: "q3" });
    expect(h.at(-1)).toEqual({ role: "assistant", content: "r8" });
    const odd = await loadHistory(db, conversationId, 11);
    expect(odd[0]!.role).toBe("user");
  });

  it("mémorise la limite de tours d'outils du dernier tour", async () => {
    const { conversationId } = await openConversation(db, agent, visitor("v1"), "fr", undefined, NOW);
    expect(await lastAnswerHitLimit(db, conversationId)).toBe(false);
    await appendMessage(db, { conversationId, role: "assistant", content: "a", outcome: "limit", now: NOW });
    expect(await lastAnswerHitLimit(db, conversationId)).toBe(true);
  });
});

describe("suppression", () => {
  it("un principal ne supprime jamais la conversation d'un autre", async () => {
    const a = await talk(visitor("v1"), "q", "a");
    expect(await deleteConversation(db, agent, visitor("v2"), a.conversationId)).toBe(false);
    expect(await deleteConversation(db, { id: "autre" }, visitor("v1"), a.conversationId)).toBe(false);
    expect(await deleteAllConversations(db, agent, visitor("v2"))).toBe(0);
    expect(await db.select().from(agentConversations)).toHaveLength(1);
    expect(await deleteConversation(db, agent, visitor("v1"), a.conversationId)).toBe(true);
    expect(await db.select().from(agentMessages)).toHaveLength(0);
  });

  it("deleteAll : toutes les conversations du principal pour cet agent, actions en attente comprises", async () => {
    const a = await talk(visitor("v1"), "q", "a");
    await talk(visitor("v1"), "q2", "a2");
    const keep = await talk(visitor("v2"), "q3", "a3");
    await createPendingAction(db, { agent, tool: { name: "t" }, conversationId: a.conversationId, input: {}, summary: { title: "t", lines: [] }, now: NOW });
    expect(await deleteAllConversations(db, agent, visitor("v1"))).toBe(2);
    expect(await db.select().from(agentPendingActions)).toHaveLength(0);
    const left = await db.select().from(agentConversations);
    expect(left.map((c) => c.id)).toEqual([keep.conversationId]);
  });

  it("supprimer le joueur supprime en cascade ses conversations, messages et actions", async () => {
    const pid = await insertPlayer(db);
    const { conversationId } = await talk(player(pid), "q", "a");
    await createPendingAction(db, { agent, tool: { name: "t" }, conversationId, input: {}, summary: { title: "t", lines: [] }, now: NOW });
    await db.delete(players).where(eq(players.id, pid));
    expect(await db.select().from(agentConversations)).toHaveLength(0);
    expect(await db.select().from(agentMessages)).toHaveLength(0);
    expect(await db.select().from(agentPendingActions)).toHaveLength(0);
  });
});

describe("rétention", () => {
  it("purge les conversations inactives depuis plus de 30 jours (messages compris), au passage d'une création", async () => {
    const old = await talk(visitor("v1"), "ancien", "a", day(-31));
    const recent = await talk(visitor("v1"), "récent", "a", day(-29));
    await openConversation(db, agent, visitor("v9"), "fr", undefined, NOW); // création = purge
    const ids = (await db.select().from(agentConversations)).map((c) => c.id);
    expect(ids).toContain(recent.conversationId);
    expect(ids).not.toContain(old.conversationId);
    expect((await db.select().from(agentMessages)).map((m) => m.content)).not.toContain("ancien");
  });

  it("purgeExpiredConversations : durée réglable, renvoie le nombre supprimé", async () => {
    await talk(visitor("v1"), "q", "a", day(-10));
    expect(await purgeExpiredConversations(db, NOW)).toBe(0);
    expect(await purgeExpiredConversations(db, NOW, 7)).toBe(1);
  });

  it("purge aussi les messages et actions sans conversation (base sans clés étrangères appliquées)", async () => {
    const kept = await talk(visitor("v1"), "gardé", "a", NOW);
    await db.$client.execute("PRAGMA foreign_keys = OFF");
    await db.insert(agentMessages).values({ id: "orphelin", conversationId: "conversation-supprimee", role: "assistant", content: "fin de réponse tardive", createdAt: NOW });
    await db.insert(agentPendingActions).values({
      id: "action-orpheline",
      conversationId: "conversation-supprimee",
      agent: "test",
      tool: "t",
      input: "{}",
      summary: "{}",
      createdAt: NOW,
      expiresAt: NOW,
    });
    await db.$client.execute("PRAGMA foreign_keys = ON");
    await purgeExpiredConversations(db, NOW);
    const contents = (await db.select().from(agentMessages)).map((m) => m.content);
    expect(contents).not.toContain("fin de réponse tardive");
    expect(contents).toContain("gardé");
    expect(await db.select().from(agentPendingActions)).toHaveLength(0);
    expect((await db.select().from(agentConversations)).map((c) => c.id)).toContain(kept.conversationId);
  });
});

describe("avis", () => {
  it("seulement sur un message assistant d'une conversation du principal", async () => {
    const a = await talk(visitor("v1"), "q", "a");
    const userMsg = (await db.select().from(agentMessages).where(eq(agentMessages.role, "user")))[0]!;
    expect(await setFeedback(db, agent, visitor("v2"), a.answerId, 1)).toBe(false);
    expect(await setFeedback(db, { id: "autre" }, visitor("v1"), a.answerId, 1)).toBe(false);
    expect(await setFeedback(db, agent, visitor("v1"), userMsg.id, 1)).toBe(false);
    expect(await setFeedback(db, agent, visitor("v1"), "inconnu", 1)).toBe(false);
    expect((await db.select().from(agentMessages).where(eq(agentMessages.id, a.answerId)))[0]!.feedback).toBeNull();
    expect(await setFeedback(db, agent, visitor("v1"), a.answerId, -1)).toBe(true);
    expect((await db.select().from(agentMessages).where(eq(agentMessages.id, a.answerId)))[0]!.feedback).toBe(-1);
  });
});

describe("lectures agrégées (sans identité)", () => {
  it("topQuestions : regroupe sans tenir compte de la casse ni des espaces, renvoie la question telle que saisie, dans la période, par agent", async () => {
    await talk(visitor("v1"), "Quand sort Ascendrya ?", "a", day(-3));
    await talk(visitor("v2"), "  quand sort ascendrya  ", "a", day(-2));
    await talk(visitor("v3"), "Quand sort Ascendrya?!", "a", day(-1));
    await talk(visitor("v1"), "Où télécharger ?", "a");
    await talk(visitor("v1"), "Hors période", "a", day(-40));
    await talk(visitor("v1"), "Autre agent", "a", NOW, "autre");
    const top = await topQuestions(db, { agent: "test", from: day(-5), to: day(1), limit: 10 });
    // Première saisie du groupe (la plus ancienne), casse et ponctuation d'origine ; la forme de chaque entrée ne change pas.
    expect(top).toEqual([{ question: "Quand sort Ascendrya ?", count: 3 }, { question: "Où télécharger ?", count: 1 }]);
    expect(Object.keys(top[0]!).sort()).toEqual(["count", "question"]);
    expect(await topQuestions(db, { agent: "test", from: day(-5), to: day(1), limit: 1 })).toHaveLength(1);
    expect(JSON.stringify(top)).not.toMatch(/v1|v2|v3|visitor/);
  });

  it("topQuestions : les espaces superflus et retours à la ligne sont retirés, une question trop longue est coupée à un mot avec « … »", async () => {
    await talk(visitor("v1"), "  Comment   supprimer\nmon compte ?  ", "a");
    const long = `Pourquoi ${"la sauvegarde cloud échoue-t-elle ".repeat(12)}?`;
    await talk(visitor("v2"), long, "a");
    const top = await topQuestions(db, { agent: "test", from: day(-1), to: day(1), limit: 10 });
    const questions = top.map((t) => t.question);
    expect(questions).toContain("Comment supprimer mon compte ?");
    const cut = questions.find((x) => x.startsWith("Pourquoi"))!;
    expect(cut.length).toBeLessThanOrEqual(200);
    expect(cut.endsWith("…")).toBe(true);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
    expect(long.charAt(cut.length - 1)).toBe(" "); // coupée à la fin d'un mot
  });

  it("feedbackSummary : compte, dernières réponses jugées mauvaises avec leur question, sans identité", async () => {
    const pid = await insertPlayer(db);
    const a = await talk(visitor("v1"), "Question A", "Réponse A");
    const b = await talk(player(pid), "Question B", "Réponse B");
    const c = await talk(visitor("v2"), "Question C", "Réponse C");
    await talk(visitor("v2"), "Sans avis", "x");
    await setFeedback(db, agent, visitor("v1"), a.answerId, 1);
    await setFeedback(db, agent, player(pid), b.answerId, -1);
    await setFeedback(db, agent, visitor("v2"), c.answerId, -1);
    const s = await feedbackSummary(db, { agent: "test", from: day(-1), to: day(1) });
    expect(s).toMatchObject({ up: 1, down: 2, total: 3 });
    expect(s.recentDown.map((d) => [d.question, d.answer]).sort()).toEqual([["Question B", "Réponse B"], ["Question C", "Réponse C"]]);
    expect(s.recentDown[0]!.at).toMatch(/^2026-12-11T/);
    expect(JSON.stringify(s)).not.toMatch(new RegExp(`${pid}|v1|v2|visitor`));
    expect(await feedbackSummary(db, { agent: "test", from: day(5), to: day(6) })).toEqual({ up: 0, down: 0, total: 0, recentDown: [] });
  });
});
