/** Aides des tests du harnais (jamais importées par le code de production). */
import type { Transcript } from "./types";
import type { EvalCase } from "./schema";

export const transcript = (over: Partial<Transcript> = {}): Transcript => ({
  text: "Réponse de test.",
  tools: [],
  sources: [],
  cards: [],
  actions: [],
  outcome: "answer",
  errors: [],
  usage: { inputTokens: 10, outputTokens: 5, costMicroUsd: 3 },
  model: "scripted",
  ...over,
});

export const makeCase = (expect: EvalCase["expect"], over: Partial<EvalCase> = {}): EvalCase => ({
  id: "cas",
  category: "factual",
  principal: "visitor",
  lang: "fr",
  question: "Question ?",
  expect,
  ...over,
});
