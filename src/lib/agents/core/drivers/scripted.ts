import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { Lang } from "@/i18n/config";
import type { ModelDriver, ModelRequest, ModelTurn, Principal, ScriptedBrain, ScriptedInput } from "../types";

export const SCRIPTED_MODEL = "scripted";
const CHUNK = 24;

const textOf = (content: Anthropic.MessageParam["content"]): string =>
  typeof content === "string" ? content : content.map((b) => (b.type === "text" ? b.text : "")).join("");

const isToolResultMessage = (m: Anthropic.MessageParam) =>
  m.role === "user" && Array.isArray(m.content) && m.content.some((b) => b.type === "tool_result");

/** Reconstruit l'entrée du cerveau : dernière question et résultats d'outils du tour courant (ceux qui la suivent). */
export function scriptedInputFrom(req: ModelRequest, ctx: { lang: Lang; principal: Principal }): ScriptedInput {
  let q = -1;
  for (let i = req.messages.length - 1; i >= 0; i--) {
    const m = req.messages[i]!;
    if (m.role === "user" && !isToolResultMessage(m)) {
      q = i;
      break;
    }
  }
  const question = q >= 0 ? textOf(req.messages[q]!.content) : "";
  const calls = new Map<string, { name: string; input: unknown }>();
  const results: ScriptedInput["results"] = [];
  let round = 0;
  for (const m of req.messages.slice(q + 1)) {
    if (m.role === "assistant" && Array.isArray(m.content)) {
      round += 1;
      for (const b of m.content) if (b.type === "tool_use") calls.set(b.id, { name: b.name, input: b.input });
    } else if (isToolResultMessage(m) && Array.isArray(m.content)) {
      for (const b of m.content) {
        if (b.type !== "tool_result") continue;
        const call = calls.get(b.tool_use_id);
        const raw = typeof b.content === "string" ? b.content : (b.content ?? []).map((c) => (c.type === "text" ? c.text : "")).join("");
        let output: unknown = raw;
        try {
          output = JSON.parse(raw);
        } catch {
          // Texte non JSON : transmis tel quel.
        }
        results.push({ name: call?.name ?? "?", input: call?.input ?? {}, output });
      }
    }
  }
  return { lang: ctx.lang, principal: ctx.principal, question, results, round, tools: req.tools.map((t) => t.name) };
}

/** Modèle factice déterministe : un cerveau à règles (par agent) remplace l'API. Aucun réseau. */
export function createScriptedDriver(brain: ScriptedBrain, ctx: { lang: Lang; principal: Principal }): ModelDriver {
  return {
    name: "scripted",
    async streamTurn(req, onText): Promise<ModelTurn> {
      const step = brain(scriptedInputFrom(req, ctx));
      const say = step.say ?? "";
      for (let i = 0; i < say.length; i += CHUNK) onText(say.slice(i, i + CHUNK));
      const content: Anthropic.ContentBlock[] = [];
      if (say) content.push({ type: "text", text: say, citations: null } as Anthropic.TextBlock);
      for (const c of step.call ?? []) {
        content.push({ type: "tool_use", id: `toolu_${randomUUID().replace(/-/g, "").slice(0, 20)}`, name: c.name, input: c.input } as Anthropic.ToolUseBlock);
      }
      const promptChars = JSON.stringify(req.messages).length + req.system.reduce((n, b) => n + b.text.length, 0);
      const outChars = say.length + JSON.stringify(step.call ?? []).length;
      return {
        content,
        stopReason: step.call && step.call.length > 0 ? "tool_use" : "end_turn",
        usage: { inputTokens: Math.ceil(promptChars / 4), outputTokens: Math.ceil(outChars / 4), cacheReadTokens: 0, cacheWriteTokens: 0 },
        model: SCRIPTED_MODEL,
      };
    },
  };
}
