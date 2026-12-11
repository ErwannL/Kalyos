/**
 * Aides de test partagées (jamais importées par le code de production) : agent de test à quatre outils,
 * pilote de modèle scripté tour par tour, comptes de test.
 */
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Db } from "@/db/client";
import { players, users } from "@/db/schema";
import { defineAgent } from "./agent";
import type { AgentEvent } from "./protocol";
import { defineTool } from "./tool";
import type { AgentDefinition, ModelDriver, ModelRequest, ModelTurn, Principal, ScriptedBrain } from "./types";

export const NOW = new Date("2026-12-11T10:00:00.000Z");

export const visitor = (id = "visitor-hash-1"): Principal => ({ kind: "visitor", visitorId: id });
export const player = (id: string, displayName = "Alice"): Principal => ({ kind: "player", playerId: id, displayName });
export const staff = (id: string, role: "owner" | "editor" = "owner"): Principal => ({ kind: "staff", userId: id, role, name: "Staff de test" });

export async function insertPlayer(db: Db, id = randomUUID()) {
  await db.insert(players).values({
    id,
    email: `${id}@exemple.fr`,
    displayName: "Alice",
    passwordHash: "x",
    consentVersion: "v1",
    consentAt: NOW,
    createdAt: NOW,
  });
  return id;
}

export async function insertUser(db: Db, id = randomUUID(), role: "owner" | "editor" = "owner") {
  await db.insert(users).values({ id, email: `${id}@kalyos.test`, name: "Staff de test", passwordHash: "x", role, createdAt: NOW });
  return id;
}

/** Traces des outils de l'agent de test. */
export const trace = { runs: [] as string[], confirmedRuns: 0 };
export const resetTrace = () => {
  trace.runs = [];
  trace.confirmedRuns = 0;
};

const noInput = z.object({});

export const publicTool = defineTool({
  name: "lookupPage",
  description: "Recherche une page publique.",
  input: z.object({ query: z.string().min(1).max(80) }),
  access: "public",
  async run(input) {
    trace.runs.push(`lookupPage:${input.query}`);
    return {
      data: { found: true, title: `Page ${input.query}` },
      sources: [{ kind: "page", title: `Page ${input.query}`, url: "/page", ref: input.query }],
    };
  },
});

export const playerTool = defineTool({
  name: "getMyData",
  description: "Données du joueur connecté.",
  input: noInput,
  access: "player",
  async run(_input, ctx) {
    trace.runs.push("getMyData");
    return { data: { who: ctx.principal.kind === "player" ? ctx.principal.playerId : null } };
  },
});

export const staffTool = defineTool({
  name: "getStats",
  description: "Statistiques (propriétaire seulement).",
  input: noInput,
  access: "staff",
  roles: ["owner"],
  async run() {
    trace.runs.push("getStats");
    return { data: { visits: 42 } };
  },
});

export const actionTool = defineTool({
  name: "renameThing",
  description: "Renomme quelque chose (action soumise à confirmation).",
  input: z.object({ name: z.string().min(1).max(40) }),
  access: "player",
  confirm: true,
  summarize: (input) => ({ title: "Renommer", lines: [`Nouveau nom : ${input.name}`] }),
  async run(input, ctx) {
    trace.runs.push(`renameThing:${input.name}`);
    if (ctx.confirmed) trace.confirmedRuns += 1;
    return { data: { renamed: input.name, message: `Renommé en ${input.name}.` } };
  },
});

export const boomTool = defineTool({
  name: "boom",
  description: "Outil qui échoue.",
  input: noInput,
  access: "public",
  async run() {
    throw new Error("secret interne : mot de passe=hunter2");
  },
});

export const bigTool = defineTool({
  name: "big",
  description: "Outil à gros résultat.",
  input: noInput,
  access: "public",
  async run() {
    return { data: { text: "x".repeat(50_000) } };
  },
});

export function makeAgent(opts: { id?: string; audience?: "public" | "staff"; scripted?: ScriptedBrain; allow?: AgentDefinition["allow"]; limits?: AgentDefinition["limits"]; enableEnv?: string } = {}): AgentDefinition {
  return defineAgent({
    id: opts.id ?? "test",
    audience: opts.audience ?? "public",
    allow: opts.allow,
    instructions: () => "Consignes de l'agent de test.",
    tools: [publicTool, playerTool, staffTool, actionTool, boomTool, bigTool],
    limits: opts.limits,
    scripted: opts.scripted,
    enableEnv: opts.enableEnv,
  });
}

// --- Pilote tour par tour --------------------------------------------------------------------------------------------

export const usage = (inputTokens = 100, outputTokens = 20) => ({ inputTokens, outputTokens, cacheReadTokens: 0, cacheWriteTokens: 0 });

export const textTurn = (text: string, over: Partial<ModelTurn> = {}): ModelTurn & { streamed?: string } => ({
  content: [{ type: "text", text, citations: null } as Anthropic.TextBlock],
  stopReason: "end_turn",
  usage: usage(),
  model: "claude-haiku-5-5",
  ...over,
});

let toolSeq = 0;
export const toolTurn = (
  calls: Array<{ name: string; input?: Record<string, unknown> }>,
  over: Partial<ModelTurn> & { text?: string } = {},
): ModelTurn => ({
  content: [
    ...(over.text ? [{ type: "text", text: over.text, citations: null } as Anthropic.TextBlock] : []),
    ...calls.map((c) => ({ type: "tool_use", id: `toolu_t${++toolSeq}`, name: c.name, input: c.input ?? {} }) as Anthropic.ToolUseBlock),
  ],
  stopReason: "tool_use",
  usage: usage(),
  model: "claude-haiku-5-5",
  ...over,
});

/** Pilote qui rend les tours dans l'ordre (le dernier se répète) et enregistre chaque requête. */
export function sequenceDriver(turns: Array<ModelTurn | (() => never)>) {
  const requests: ModelRequest[] = [];
  const driver: ModelDriver = {
    name: "scripted",
    async streamTurn(req, onText) {
      // Copie : la boucle modifie ensuite ses tableaux de messages.
      requests.push({ ...req, messages: structuredClone(req.messages) });
      const t = turns[Math.min(requests.length - 1, turns.length - 1)]!;
      if (typeof t === "function") return t();
      for (const b of t.content) if (b.type === "text") onText(b.text);
      return t;
    },
  };
  return { driver, requests };
}

export function collectEvents() {
  const events: AgentEvent[] = [];
  return { events, emit: (e: AgentEvent) => void events.push(e) };
}

/** Lit un flux SSE complet et renvoie les événements décodés. */
export async function readSse(stream: ReadableStream<Uint8Array>): Promise<AgentEvent[]> {
  const text = await new Response(stream).text();
  return text
    .split("\n\n")
    .filter((c) => c.startsWith("data: "))
    .map((c) => JSON.parse(c.slice(6)) as AgentEvent);
}
