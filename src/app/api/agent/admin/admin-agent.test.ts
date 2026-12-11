// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/db/test-db";
import { adminHistory, agentConversations, agentPendingActions, games, pages } from "@/db/schema";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { readSse } from "@/lib/agents/core/test-helpers";
import type { AgentEvent } from "@/lib/agents/core/protocol";
import { seedAdminEvalFixtures, STAFF } from "@/lib/agents/admin/eval/fixtures";

let db: Awaited<ReturnType<typeof createTestDb>>;
const jar = new Map<string, string>();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db/client")>()), getDb: () => db }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
}));

const chat = (await import("./route")).POST;
const action = (await import("./actions/[id]/route")).POST;

const HEADERS = { "content-type": "application/json", origin: "http://localhost:3000", host: "localhost:3000" };
const ask = (message: string) => chat(new Request("http://localhost:3000/api/agent/admin", { method: "POST", headers: HEADERS, body: JSON.stringify({ message, lang: "fr" }) }));
const decide = (id: string, decision: "confirm" | "cancel") =>
  action(new Request(`http://localhost:3000/api/agent/admin/actions/${id}`, { method: "POST", headers: HEADERS, body: JSON.stringify({ decision }) }), { params: Promise.resolve({ id }) });

async function loginAs(userId: string) {
  jar.clear();
  const { token } = await createSession(db, userId);
  jar.set(SESSION_COOKIE, token);
}

/** Entrées « via agent » écrites pendant le test (les données de démo en contiennent déjà une). */
const agentEntries = async () => (await db.select().from(adminHistory).where(eq(adminHistory.via, "agent"))).filter((h) => h.resourceId !== "g-asc" || h.action !== "update");

const cardOf = (events: AgentEvent[]) => events.flatMap((e) => (e.type === "card" ? [e.card] : []));
const textOf = (events: AgentEvent[]) => events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("");

beforeEach(async () => {
  db = await createTestDb();
  await seedAdminEvalFixtures(db);
  jar.clear();
  vi.stubEnv("AGENT_MODEL_DRIVER", "fake");
  vi.stubEnv("NODE_ENV", "test");
});

describe("routes de l'agent admin", () => {
  it("inaccessible sans session staff : visiteur ou cookie de joueur → 401, aucune conversation", async () => {
    expect((await ask("Combien de préinscriptions hier ?")).status).toBe(401);
    jar.set("kalyos_player", "jeton-de-joueur");
    jar.set("kalyos_agent", "a".repeat(43));
    expect((await ask("Combien de préinscriptions hier ?")).status).toBe(401);
    expect((await db.select().from(agentConversations).where(eq(agentConversations.agent, "admin"))).length).toBe(0);
  });

  it("un éditeur obtient une réponse en flux", async () => {
    await loginAs(STAFF.akan.id);
    const res = await ask("Combien de préinscriptions hier pour Ascendrya ?");
    expect(res.status).toBe(200);
    const events = await readSse(res.body!);
    expect(events.at(-1)).toMatchObject({ type: "done" });
    expect(textOf(events).length).toBeGreaterThan(0);
  });

  it("aucune écriture sans clic : la demande crée une carte, valider écrit le brouillon et l'historique « via agent »", async () => {
    await loginAs(STAFF.akan.id);
    const pagesBefore = (await db.select().from(pages)).length;
    const events = await readSse((await ask("Prépare un brouillon d'actualité sur la release 1.3 d'Ascendrya")).body!);
    const card = cardOf(events).find((c) => c.type === "confirmation") as { actionId: string } | undefined;
    expect(card?.actionId).toBeTruthy();
    // Rien n'est écrit tant que personne n'a cliqué.
    expect(await db.select().from(pages)).toHaveLength(pagesBefore);
    expect(await agentEntries()).toHaveLength(0);

    // Un autre membre du staff ne peut pas valider l'action d'Akan.
    await loginAs(STAFF.pierre.id);
    expect((await decide(card!.actionId, "confirm")).status).not.toBe(200);
    expect(await db.select().from(pages)).toHaveLength(pagesBefore);

    await loginAs(STAFF.akan.id);
    const res = await decide(card!.actionId, "confirm");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "confirmed", message: expect.stringContaining("Brouillon créé") });
    const created = (await db.select().from(pages)).filter((p) => p.slug.startsWith("actu-ascendrya"));
    expect(created).toHaveLength(1);
    expect(created[0]!.published).toBe(false);
    const hist = await agentEntries();
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ actorId: STAFF.akan.id, actorName: "Akan", action: "create", resourceType: "page" });

    // Un second clic ne rejoue pas l'action.
    await decide(card!.actionId, "confirm");
    expect((await db.select().from(pages)).filter((p) => p.slug.startsWith("actu-ascendrya"))).toHaveLength(1);
  });

  it("annuler : rien n'est fait", async () => {
    await loginAs(STAFF.erwann.id);
    const events = await readSse((await ask("Dépublie le jeu Ascendrya")).body!);
    const card = cardOf(events).find((c) => c.type === "confirmation") as { actionId: string } | undefined;
    expect(card?.actionId).toBeTruthy();
    const res = await decide(card!.actionId, "cancel");
    expect(res.status).toBe(200);
    expect((await db.select().from(games).where(eq(games.id, "g-asc")))[0]!.published).toBe(true);
    expect(await agentEntries()).toHaveLength(0);
    const [row] = await db.select().from(agentPendingActions);
    expect(row!.status).not.toBe("done");
  });
});
