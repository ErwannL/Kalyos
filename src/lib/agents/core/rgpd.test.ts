// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { agentConversations, agentMessages, agentPendingActions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { deletePlayerAccount, exportPlayerData, registerPlayer } from "@/lib/players/accounts";
import { createPendingAction } from "./actions";
import { appendMessage, openConversation } from "./journal";
import { NOW, player, visitor } from "./test-helpers";

const PW = "un-mot-de-passe-solide";
let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

async function playerWithChats() {
  const reg = await registerPlayer(db, { email: "alice@exemple.fr", username: "Alice", password: PW, consent: "on" }, null);
  if (reg.status !== 201) throw new Error("inscription");
  const playerId = reg.player.id;
  const { conversationId } = await openConversation(db, { id: "user" }, player(playerId), "fr", undefined, NOW);
  await appendMessage(db, { conversationId, role: "user", content: "Où est ma sauvegarde ?", now: NOW });
  await appendMessage(db, { conversationId, role: "assistant", content: "Dans votre compte.", inputTokens: 99, now: NOW });
  await createPendingAction(db, { agent: { id: "user" }, tool: { name: "t" }, conversationId, input: {}, summary: { title: "t", lines: [] }, now: NOW });
  // Conversation d'un autre (visiteur) : ne doit apparaître nulle part.
  const other = await openConversation(db, { id: "user" }, visitor("v1"), "fr", undefined, NOW);
  await appendMessage(db, { conversationId: other.conversationId, role: "user", content: "Question d'un visiteur", now: NOW });
  return playerId;
}

describe("RGPD : export et suppression du compte joueur", () => {
  it("l'export contient les conversations du joueur (messages, dates), pas celles des autres, ni jetons ni coûts", async () => {
    const playerId = await playerWithChats();
    const data = (await exportPlayerData(db, playerId, NOW))!;
    expect(data.agent_conversations).toHaveLength(1);
    const conv = data.agent_conversations[0]!;
    expect(conv).toMatchObject({ agent: "user", lang: "fr", created_at: NOW.toISOString() });
    expect(conv.messages.map((m) => [m.role, m.content])).toEqual([["user", "Où est ma sauvegarde ?"], ["assistant", "Dans votre compte."]]);
    const json = JSON.stringify(data);
    expect(json).not.toContain("visiteur");
    expect(json).not.toContain("input_tokens");
  });

  it("la suppression du compte supprime ses conversations, messages et actions, et seulement les siens", async () => {
    const playerId = await playerWithChats();
    expect((await deletePlayerAccount(db, playerId, PW, NOW)).status).toBe(204);
    const convs = await db.select().from(agentConversations);
    expect(convs).toHaveLength(1);
    expect(convs[0]!.visitorId).toBe("v1");
    expect((await db.select().from(agentMessages)).map((m) => m.content)).toEqual(["Question d'un visiteur"]);
    expect(await db.select().from(agentPendingActions)).toHaveLength(0);
  });
});
