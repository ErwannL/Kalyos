import type { ModelEffort, ModelUsage } from "./types";

export const DEFAULT_MODEL_FAST = "claude-haiku-5-5";
export const DEFAULT_MODEL_DEEP = "claude-sonnet-5-5";

/** Tours d'outils après lesquels le niveau rapide cède la place au niveau approfondi. */
export const ESCALATION_TOOL_ROUNDS = 3;
/** Au-delà de ce nombre de caractères, la question est jugée longue. */
export const LONG_QUESTION_CHARS = 280;

/** Tarifs en USD par million de tokens, soit des micro-USD par token. */
export interface ModelPrice {
  input: number;
  output: number;
}
export const PRICES: Record<string, ModelPrice> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};
const FALLBACK_PRICE = PRICES["claude-opus-5-5"]!;
const CACHE_READ_FACTOR = 0.1;
const CACHE_WRITE_FACTOR = 1.25;

/** Coût estimé en micro-USD (entier, arrondi au supérieur). Modèle inconnu : tarif Opus, par prudence. */
export function estimateCostMicroUsd(model: string, usage: ModelUsage): number {
  const p = PRICES[model] ?? FALLBACK_PRICE;
  const cost =
    usage.inputTokens * p.input +
    usage.outputTokens * p.output +
    usage.cacheReadTokens * p.input * CACHE_READ_FACTOR +
    usage.cacheWriteTokens * p.input * CACHE_WRITE_FACTOR;
  // Arrondi de précaution contre les erreurs flottantes (0,1 × 3 = 0,30000000000000004) avant le plafond.
  return Math.ceil(Math.round(cost * 1e6) / 1e6);
}

export type ModelTier = "fast" | "deep";
export interface ModelChoice {
  tier: ModelTier;
  model: string;
  effort: ModelEffort;
  reason: string;
}

export function modelFor(tier: ModelTier, env: Record<string, string | undefined> = process.env): string {
  return tier === "fast"
    ? env.AGENT_MODEL_FAST?.trim() || DEFAULT_MODEL_FAST
    : env.AGENT_MODEL_DEEP?.trim() || DEFAULT_MODEL_DEEP;
}

export function choiceFor(tier: ModelTier, reason: string, env: Record<string, string | undefined> = process.env): ModelChoice {
  return { tier, model: modelFor(tier, env), effort: tier === "fast" ? "low" : "medium", reason };
}

const COMPARISON = /\b(compar\w*|diff[eé]rences?|versus|vs\.?|bilan|r[eé]capitul\w*|r[eé]cap|synth[eè]se|summar\w*|overview|trade-?offs?|pros and cons|avantages et inconv[eé]nients)\b/i;

/** Nombre de questions : points d'interrogation (français ou anglais) suivis de texte. */
function countQuestions(text: string): number {
  return (text.match(/\?+\s*(?=\S)/g) ?? []).length + (/\?\s*$/.test(text.trim()) ? 1 : 0);
}

/** Routage du modèle (docs/agents.md, section 6) : rapide par défaut, approfondi quand la question le demande. */
export function chooseModel(
  input: { question: string; previousHitLimit?: boolean },
  env: Record<string, string | undefined> = process.env,
): ModelChoice {
  const q = input.question;
  if (input.previousHitLimit) return choiceFor("deep", "previous_hit_limit", env);
  if (q.length > LONG_QUESTION_CHARS) return choiceFor("deep", "long_question", env);
  if (countQuestions(q) >= 2) return choiceFor("deep", "multiple_questions", env);
  if (COMPARISON.test(q)) return choiceFor("deep", "comparison_or_summary", env);
  return choiceFor("fast", "default", env);
}
