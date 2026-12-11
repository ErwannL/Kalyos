// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { appendMessage, openConversation, setFeedback } from "@/lib/agents/core/journal";
import { insertPlayer, NOW, player, visitor } from "@/lib/agents/core/test-helpers";
import { loadAgentFeedback, truncateText } from "./agent-feedback";

let db: Awaited<ReturnType<typeof createTestDb>>;
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
beforeEach(async () => {
  db = await createTestDb();
});

async function talk(who: Parameters<typeof openConversation>[2], q: string, a: string, at: Date, vote?: 1 | -1, agentId = "user") {
  const { conversationId } = await openConversation(db, { id: agentId }, who, "fr", undefined, at);
  await appendMessage(db, { conversationId, role: "user", content: q, now: at });
  const answerId = await appendMessage(db, { conversationId, role: "assistant", content: a, now: at });
  if (vote) await setFeedback(db, { id: agentId }, who, answerId, vote);
  return { conversationId, answerId };
}

describe("truncateText", () => {
  it("laisse un texte court, tronque proprement un texte long", () => {
    expect(truncateText("  court  ", 10)).toBe("court");
    const t = truncateText("a".repeat(250), 200);
    expect(Array.from(t)).toHaveLength(200);
    expect(t.endsWith("…")).toBe(true);
    expect(truncateText("😀".repeat(10), 5)).toBe("😀😀😀😀…");
  });
});

describe("loadAgentFeedback", () => {
  it("état vide : zéros, taux nul, aucune liste", async () => {
    expect(await loadAgentFeedback(db, "owner", NOW)).toEqual({ up: 0, down: 0, total: 0, usefulPercent: null, excerpts: { recentDown: [], topQuestions: [] } });
  });

  it("compte sur 30 jours : un avis plus ancien est ignoré, le taux est arrondi", async () => {
    await talk(visitor("v1"), "Q1", "R1", ago(1), 1);
    await talk(visitor("v2"), "Q2", "R2", ago(2), 1);
    await talk(visitor("v3"), "Q3", "R3", ago(3), -1);
    await talk(visitor("v4"), "Ancienne", "R4", ago(31), -1);
    await talk(visitor("v5"), "Ancienne 2", "R5", ago(45), 1);
    const r = await loadAgentFeedback(db, "owner", NOW);
    expect(r).toMatchObject({ up: 2, down: 1, total: 3, usefulPercent: 67 });
    expect(r.excerpts!.recentDown.map((d) => d.question)).toEqual(["Q3"]);
    expect(r.excerpts!.topQuestions.map((q) => q.question)).not.toContain("ancienne");
  });

  it("ignore les autres agents", async () => {
    await talk(visitor("v1"), "Autre", "R", ago(1), -1, "admin");
    expect((await loadAgentFeedback(db, "owner", NOW)).total).toBe(0);
  });

  it("5 dernières réponses « pas utiles », tronquées, les plus récentes d'abord", async () => {
    for (let i = 1; i <= 7; i++) await talk(visitor(`v${i}`), `Question ${i} ${"q".repeat(300)}`, `Réponse ${i} ${"r".repeat(400)}`, new Date(NOW.getTime() - i * 3_600_000), -1);
    const r = await loadAgentFeedback(db, "owner", NOW);
    expect(r.down).toBe(7);
    expect(r.excerpts!.recentDown).toHaveLength(5);
    expect(r.excerpts!.recentDown[0]!.question.startsWith("Question 1 ")).toBe(true);
    for (const d of r.excerpts!.recentDown) {
      expect(Array.from(d.question).length).toBeLessThanOrEqual(200);
      expect(Array.from(d.answer).length).toBeLessThanOrEqual(300);
      expect(d.at).toMatch(/^2026-12-1\dT/);
    }
  });

  it("5 questions les plus fréquentes avec leur nombre", async () => {
    for (let i = 0; i < 3; i++) await talk(visitor(`a${i}`), "Quand sort Ascendrya ?", "R", ago(1));
    for (let i = 0; i < 2; i++) await talk(visitor(`b${i}`), "Où télécharger ?", "R", ago(1));
    for (const q of ["c", "d", "e", "f"]) await talk(visitor(`z${q}`), `Question ${q}`, "R", ago(1));
    const r = await loadAgentFeedback(db, "owner", NOW);
    expect(r.excerpts!.topQuestions).toHaveLength(5);
    expect(r.excerpts!.topQuestions.slice(0, 2)).toEqual([{ question: "Quand sort Ascendrya ?", count: 3 }, { question: "Où télécharger ?", count: 2 }]);
  });

  it("aucune identité ni identifiant de conversation dans le résultat", async () => {
    const pid = await insertPlayer(db);
    const a = await talk(player(pid), "Question joueur", "Réponse", ago(1), -1);
    const b = await talk(visitor("visiteur-secret"), "Question visiteur", "Réponse", ago(1), -1);
    const r = await loadAgentFeedback(db, "owner", NOW);
    const s = JSON.stringify(r);
    for (const bad of [pid, "visiteur-secret", a.conversationId, a.answerId, b.conversationId, b.answerId]) expect(s).not.toContain(bad);
    expect(s).not.toMatch(/player_?id|user_?id|visitor_?id|conversation/i);
    expect(Object.keys(r.excerpts!.recentDown[0]!).sort()).toEqual(["answer", "at", "question"]);
  });

  it("éditeur : compteurs seulement, aucun texte lu ni renvoyé", async () => {
    await talk(visitor("v1"), "Question secrète Q1", "Réponse secrète R1", ago(1), -1);
    await talk(visitor("v2"), "Question secrète Q2", "Réponse secrète R2", ago(1), 1);
    const select = vi.spyOn(db, "select");
    const r = await loadAgentFeedback(db, "editor", NOW);
    expect(r).toEqual({ up: 1, down: 1, total: 2, usefulPercent: 50, excerpts: null });
    expect(JSON.stringify(r)).not.toContain("secrète");
    // Une seule lecture (les compteurs) : ni les réponses « pas utiles », ni les questions fréquentes ne sont interrogées.
    expect(select).toHaveBeenCalledTimes(1);
    select.mockClear();
    await loadAgentFeedback(db, "owner", NOW);
    expect(select.mock.calls.length).toBeGreaterThan(2);
  });
});
