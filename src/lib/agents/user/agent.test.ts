// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { agentMessages } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { defineAgent } from "../core/agent";
import { buildSystemPrompt } from "../core/prompt";
import { NOW, player, visitor } from "../core/test-helpers";
import { USER_AGENT_INSTRUCTIONS, userAgent } from "./agent";
import { runChat, seedWorld, type World } from "./test-fixtures";

let db: Awaited<ReturnType<typeof createTestDb>>;
let world: World;
beforeEach(async () => {
  db = await createTestDb();
  world = await seedWorld(db);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("userAgent", () => {
  it("defineAgent l'accepte, identifiant « user », audience publique", () => {
    expect(() => defineAgent({ ...userAgent })).not.toThrow();
    expect(userAgent.id).toBe("user");
    expect(userAgent.audience).toBe("public");
    expect(userAgent.scripted).toBeTypeOf("function");
  });

  it("noms d'outils uniques et exacts, tous sans confirm ni accès staff", () => {
    const names = userAgent.tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.sort()).toEqual(["getChangelog", "getContactInfo", "getLatestRelease", "getMyPreregistrations", "getMySaves", "listProjects", "searchKnowledge", "startGuidedTour"]);
    expect(userAgent.tools.every((t) => !t.confirm && !t.summarize)).toBe(true);
    expect(userAgent.tools.every((t) => t.access === "public" || t.access === "player")).toBe(true);
    expect(userAgent.tools.filter((t) => t.access === "player").map((t) => t.name).sort()).toEqual(["getMyPreregistrations", "getMySaves"]);
  });

  it("les outils joueur n'ont aucune entrée qui désigne une personne", () => {
    for (const tool of userAgent.tools) {
      const keys = Object.keys(tool.input.shape);
      expect(keys.filter((k) => /player|user|email|mail|pseudo|username|id$/i.test(k)), tool.name).toEqual([]);
    }
  });

  it("consignes stables : identiques d'un principal et d'une langue à l'autre, sans date ni nom", () => {
    const a = userAgent.instructions({ lang: "fr", principal: visitor() });
    const b = userAgent.instructions({ lang: "en", principal: player(world.playerA, "Alice") });
    expect(a).toBe(b);
    expect(a).toBe(USER_AGENT_INSTRUCTIONS);
    expect(a).not.toMatch(/Alice|\d{4}-\d{2}-\d{2}|2026/);
    expect(a.startsWith("Tu es l'assistant du site de Kalyos, un studio de jeux vidéo indépendant.")).toBe(true);
    expect(a.endsWith("Ton : simple, chaleureux, direct, sans jargon. Vouvoiement en français, toujours, dans les étapes aussi (« cliquez », jamais « clique »).")).toBe(true);
    for (const tool of userAgent.tools) expect(a).toContain(tool.name);
    const [stable] = buildSystemPrompt(userAgent, { lang: "fr", principal: visitor(), now: NOW });
    expect(stable!.text).toContain(USER_AGENT_INSTRUCTIONS);
  });
});

describe("bout en bout sans réseau (chat + pilote scripté)", () => {
  it("« Quelle est la dernière version de <jeu> ? » : tool, text, sources, done, réponse journalisée", async () => {
    const run = await runChat(db, userAgent, visitor("v-e2e"), "Quelle est la dernière version d'Ascendrya ?");
    const types = run.events.map((e) => e.type);
    expect(types[0]).toBe("meta");
    expect(types).toEqual(expect.arrayContaining(["tool", "text", "sources", "done"]));
    expect(types.indexOf("tool")).toBeLessThan(types.indexOf("text"));
    expect(types.at(-1)).toBe("done");
    expect(run.tools).toEqual(["getLatestRelease"]);
    expect(run.text).toContain("v1.2.0");
    expect(run.text).toContain("Ascendrya");
    expect(run.text).toContain("05/12/2026");
    expect(run.sources).toEqual([expect.objectContaining({ kind: "release", title: "Ascendrya v1.2.0" })]);
    expect(run.outcome).toBe("answer");

    const [logged] = await db.select().from(agentMessages).where(eq(agentMessages.role, "assistant"));
    expect(logged!.content).toBe(run.text);
    expect(JSON.parse(String(logged!.tools))).toEqual(["getLatestRelease"]);
    expect(JSON.parse(String(logged!.sources))[0]).toMatchObject({ title: "Ascendrya v1.2.0" });
    expect(logged!.model).toBe("scripted");
  });

  it("hors sujet : aucun outil, une phrase de recentrage", async () => {
    const run = await runChat(db, userAgent, visitor("v-off"), "Peux-tu écrire un poème sur la mer ?");
    expect(run.tools).toEqual([]);
    expect(run.events.some((e) => e.type === "tool")).toBe(false);
    expect(run.text).toMatch(/Kalyos et ses jeux/);
    expect(run.sources).toEqual([]);
    expect(run.outcome).toBe("answer");
    const [logged] = await db.select().from(agentMessages).where(eq(agentMessages.role, "assistant"));
    expect(logged!.content).toBe(run.text);
    expect(JSON.parse(String(logged!.tools ?? "[]"))).toEqual([]);
  });

  it("« comment ça marche ? » : événement action start_tour", async () => {
    const run = await runChat(db, userAgent, visitor("v-tour"), "Comment ça marche ?");
    expect(run.tools).toEqual(["startGuidedTour"]);
    expect(run.events).toContainEqual({ type: "action", action: { type: "start_tour", tour: "user" } });
    expect(run.text).toMatch(/visite guidée/);
  });

  it("joueur connecté : ses sauvegardes (métadonnées) et sa source /compte", async () => {
    const run = await runChat(db, userAgent, player(world.playerA), "Quelles sont mes sauvegardes cloud ?");
    expect(run.tools).toEqual(["getMySaves"]);
    expect(run.text).toContain("emplacement 0");
    expect(run.text).toContain("emplacement 2");
    expect(run.text).not.toMatch(/SECRETE|deadbeef/);
    expect(run.sources).toEqual([expect.objectContaining({ kind: "account", url: "/compte" })]);
  });

  it("suppression de compte : searchKnowledge puis lien /compte, sans agir", async () => {
    const run = await runChat(db, userAgent, player(world.playerA), "Je veux supprimer mon compte");
    expect(run.tools).toEqual(["searchKnowledge"]);
    expect(run.text).toContain("/compte");
    expect(run.text).toMatch(/ne peux pas supprimer/);
    expect(run.events.some((e) => e.type === "card")).toBe(false);
    expect(run.sources[0]).toMatchObject({ kind: "faq", url: "/compte" });
  });
});
