import { describe, expect, it } from "vitest";
import type { AgentEvent, ChatMessageDTO } from "@/lib/agents/core/protocol";
import { chatReducer, initialChatState, isBusy, toPlainText, type AssistantMessage, type ChatAction, type ChatState } from "./chat-state";

const run = (actions: ChatAction[], from: ChatState = initialChatState) => actions.reduce(chatReducer, from);
const ev = (event: AgentEvent): ChatAction => ({ type: "event", event });
const send = (text = "Bonjour"): ChatAction => ({ type: "send", userId: "u1", assistantId: "a1", text });
const assistant = (s: ChatState) => s.messages[s.messages.length - 1] as AssistantMessage;

describe("chatReducer", () => {
  it("envoi : ajoute la question et une réponse en attente, statut sending", () => {
    const s = run([send()]);
    expect(s.status).toBe("sending");
    expect(s.messages).toHaveLength(2);
    expect(s.messages[0]).toEqual({ id: "u1", role: "user", content: "Bonjour" });
    expect(assistant(s)).toMatchObject({ role: "assistant", content: "", streaming: true, persisted: false });
    expect(isBusy(s)).toBe(true);
  });

  it("streaming : meta, texte accumulé, outil, sources, carte, fin", () => {
    const s = run([
      send(),
      ev({ type: "meta", conversationId: "c1", messageId: "m1" }),
      ev({ type: "tool", name: "getLatestRelease", state: "start" }),
      ev({ type: "text", delta: "Bon" }),
      ev({ type: "text", delta: "jour" }),
      ev({ type: "sources", sources: [{ kind: "page", title: "Accueil", url: "/" }] }),
      ev({ type: "card", card: { type: "confirmation", actionId: "x", title: "t", lines: [], expiresAt: "2030-01-01T00:00:00Z" } }),
    ]);
    expect(s.conversationId).toBe("c1");
    expect(s.status).toBe("streaming");
    const m = assistant(s);
    expect(m).toMatchObject({ id: "m1", persisted: true, content: "Bonjour", streaming: true, tool: null });
    expect(m.sources).toHaveLength(1);
    expect(m.cards).toHaveLength(1);
    const done = run([ev({ type: "done", outcome: "answer" })], s);
    expect(done.status).toBe("idle");
    expect(assistant(done)).toMatchObject({ streaming: false, outcome: "answer" });
  });

  it("l'indicateur d'outil suit start / end", () => {
    const s = run([send(), ev({ type: "tool", name: "t", state: "start" })]);
    expect(assistant(s).tool).toBe("t");
    expect(assistant(run([ev({ type: "tool", name: "t", state: "end" })], s)).tool).toBeNull();
  });

  it("erreur du flux : garde le texte reçu, mémorise le code et le délai", () => {
    const s = run([send(), ev({ type: "text", delta: "début" }), ev({ type: "error", code: "rate_limited", message: "x", retryAfter: 30 })]);
    expect(s.status).toBe("idle");
    expect(assistant(s)).toMatchObject({ content: "début", streaming: false, error: { code: "rate_limited", retryAfter: 30 } });
  });

  it("erreur de requête (JSON non-flux ou réseau)", () => {
    const s = run([send(), { type: "request-error", error: { code: "network" } }]);
    expect(s.status).toBe("idle");
    expect(assistant(s)).toMatchObject({ streaming: false, error: { code: "network" } });
  });

  it("arrêt : le texte déjà reçu reste, le message est marqué interrompu", () => {
    const s = run([send(), ev({ type: "text", delta: "partiel" }), { type: "stop" }]);
    expect(s.status).toBe("idle");
    expect(assistant(s)).toMatchObject({ content: "partiel", streaming: false, stopped: true });
    // Un événement tardif ne ressuscite pas le message.
    expect(assistant(run([ev({ type: "text", delta: "!" })], s)).content).toBe("partiel");
  });

  it("stream-ended sans done : plus rien en cours", () => {
    const s = run([send(), ev({ type: "text", delta: "a" }), { type: "stream-ended" }]);
    expect(s.status).toBe("idle");
    expect(assistant(s).streaming).toBe(false);
  });

  it("nouvelle conversation : vide l'affichage et oublie l'identifiant, garde la durée de conservation", () => {
    const s = run([
      { type: "history-loading" },
      { type: "history-loaded", conversation: null, retentionDays: 30 },
      send(),
      ev({ type: "meta", conversationId: "c1", messageId: "m1" }),
      { type: "reset" },
    ]);
    expect(s).toEqual({ ...initialChatState, retentionDays: 30 });
  });

  it("historique : charge messages et durée, puis ignore un chargement tardif après un envoi", () => {
    const dto: ChatMessageDTO[] = [
      { id: "1", role: "user", content: "q", sources: [], feedback: null, createdAt: "2026-12-01T10:00:00Z" },
      { id: "2", role: "assistant", content: "r", sources: [], feedback: 1, createdAt: "2026-12-01T10:00:01Z" },
    ];
    const loaded = run([{ type: "history-loading" }, { type: "history-loaded", conversation: { id: "c9", messages: dto }, retentionDays: 14 }]);
    expect(loaded.conversationId).toBe("c9");
    expect(loaded.retentionDays).toBe(14);
    expect(loaded.messages).toHaveLength(2);
    expect(assistant(loaded)).toMatchObject({ id: "2", persisted: true, feedback: 1, streaming: false });
    const late = run([{ type: "history-loading" }, send(), { type: "history-loaded", conversation: { id: "c9", messages: dto }, retentionDays: 14 }]);
    expect(late.messages).toHaveLength(2);
    expect(late.conversationId).toBeNull();
    expect(run([{ type: "history-loading" }, { type: "history-failed" }]).historyFailed).toBe(true);
  });

  it("avis modifiable et décision de carte", () => {
    const base = run([send(), ev({ type: "meta", conversationId: "c", messageId: "m1" }), ev({ type: "card", card: { type: "confirmation", actionId: "x", title: "t", lines: [], expiresAt: "z" } }), ev({ type: "done", outcome: "answer" })]);
    const fb = run([{ type: "feedback", messageId: "m1", value: 1 }, { type: "feedback", messageId: "m1", value: -1 }], base);
    expect(assistant(fb).feedback).toBe(-1);
    const busy = run([{ type: "card-busy", messageId: "m1", actionId: "x", busy: true }], base);
    expect(assistant(busy).cards[0]).toMatchObject({ busy: true, decision: null });
    const decided = run([{ type: "card-decided", messageId: "m1", actionId: "x", status: "confirmed", message: "ok" }], busy);
    expect(assistant(decided).cards[0]).toMatchObject({ busy: false, decision: { status: "confirmed", message: "ok" } });
  });

  it("tour indisponible : note sur le dernier message", () => {
    expect(assistant(run([send(), { type: "tour-unavailable" }])).tourUnavailable).toBe(true);
  });
});

describe("toPlainText", () => {
  it("retire la mise en forme Markdown", () => {
    expect(toPlainText("## Titre\n\n**gras** et [lien](/x)\n\n- a\n- b")).toBe("Titre\n\ngras et lien\n\na\nb");
  });

  describe("history-resync", () => {
    const dto = (id: string, role: "user" | "assistant", content: string): ChatMessageDTO => ({ id, role, content, sources: [], feedback: null, createdAt: "2026-12-01T10:00:00Z" });
    const withConversation = () =>
      run([
        send("Mes sauvegardes ?"),
        ev({ type: "meta", conversationId: "c1", messageId: "m1" }),
        ev({ type: "text", delta: "Voici" }),
        ev({ type: "done", outcome: "answer" }),
      ]);

    it("le serveur n'a plus de conversation : l'état est vidé", () => {
      const s = run([{ type: "history-resync", conversation: null, retentionDays: 30 }], withConversation());
      expect(s).toMatchObject({ messages: [], conversationId: null, status: "idle", retentionDays: 30 });
    });

    it("une autre conversation côté serveur remplace l'affichage", () => {
      const s = run(
        [{ type: "history-resync", conversation: { id: "c2", messages: [dto("x1", "user", "Bonjour"), dto("x2", "assistant", "Salut")] }, retentionDays: 14 }],
        withConversation(),
      );
      expect(s.conversationId).toBe("c2");
      expect(s.messages.map((m) => m.content)).toEqual(["Bonjour", "Salut"]);
      expect(s.retentionDays).toBe(14);
    });

    it("la même conversation : état conservé tel quel", () => {
      const before = withConversation();
      const s = run([{ type: "history-resync", conversation: { id: "c1", messages: [dto("z", "user", "autre texte")] }, retentionDays: 30 }], before);
      expect(s.messages).toBe(before.messages);
    });

    it("jamais pendant un envoi ni sur un panneau vide (« Nouvelle conversation »)", () => {
      const sending = run([send()]);
      expect(run([{ type: "history-resync", conversation: null, retentionDays: 30 }], sending).messages).toHaveLength(2);
      const emptied = run([{ type: "reset" }], withConversation());
      const s = run([{ type: "history-resync", conversation: { id: "c1", messages: [dto("a", "user", "ancienne")] }, retentionDays: 30 }], emptied);
      expect(s.messages).toEqual([]);
      expect(s.conversationId).toBeNull();
    });
  });
});
