import { describe, expect, it } from "vitest";
import { chooseModel, estimateCostMicroUsd, modelFor } from "./routing";
import { usage } from "./test-helpers";

describe("estimateCostMicroUsd", () => {
  it("applique les tarifs par modèle (micro-USD par token), arrondi au supérieur", () => {
    expect(estimateCostMicroUsd("claude-haiku-5-5", usage(1000, 100))).toBe(150); // 1000×0,1 + 100×0,5
    expect(estimateCostMicroUsd("claude-sonnet-5-5", usage(1000, 100))).toBe(3000); // 2000 + 1000
    expect(estimateCostMicroUsd("claude-opus-5-5", usage(1000, 100))).toBe(6000); // 4000 + 2000
    expect(estimateCostMicroUsd("claude-haiku-5-5", usage(1, 1))).toBe(1); // 0,6 → 1
    expect(estimateCostMicroUsd("claude-haiku-5-5", usage(0, 0))).toBe(0);
  });
  it("cache : lecture à 0,1 × entrée, écriture à 1,25 × entrée", () => {
    const u = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 10_000, cacheWriteTokens: 1000 };
    expect(estimateCostMicroUsd("claude-sonnet-5-5", u)).toBe(2000 + 2500); // 10000×0,2 + 1000×2,5
  });
  it("modèle inconnu : tarif Opus", () => {
    expect(estimateCostMicroUsd("autre-modele", usage(1000, 100))).toBe(6000);
  });
});

describe("chooseModel", () => {
  const env = {};
  it("rapide par défaut, effort low", () => {
    expect(chooseModel({ question: "Quelle est la dernière version d'Ascendrya ?" }, env)).toMatchObject({ tier: "fast", model: "claude-haiku-5-5", effort: "low" });
  });
  it("approfondi : question longue (> 280 caractères)", () => {
    expect(chooseModel({ question: "a".repeat(280) }, env).tier).toBe("fast");
    expect(chooseModel({ question: "a".repeat(281) }, env)).toMatchObject({ tier: "deep", model: "claude-sonnet-5-5", effort: "medium", reason: "long_question" });
  });
  it("approfondi : plusieurs questions", () => {
    expect(chooseModel({ question: "C'est quand ? Et sur quelle plateforme ?" }, env).reason).toBe("multiple_questions");
    expect(chooseModel({ question: "C'est quand ?" }, env).tier).toBe("fast");
  });
  it("approfondi : comparaison ou bilan, en français et en anglais", () => {
    for (const q of ["Compare Ascendrya et Filon", "Quelle différence entre les versions", "Fais-moi un bilan du studio", "Give me a summary of the studio", "What is the difference between the games", "Ascendrya vs Filon"]) {
      expect(chooseModel({ question: q }, env).tier, q).toBe("deep");
    }
  });
  it("approfondi : le tour précédent a atteint la limite", () => {
    expect(chooseModel({ question: "Salut", previousHitLimit: true }, env)).toMatchObject({ tier: "deep", reason: "previous_hit_limit" });
  });
  it("modèles réglables par l'environnement", () => {
    const e = { AGENT_MODEL_FAST: "rapide-x", AGENT_MODEL_DEEP: "profond-y" };
    expect(modelFor("fast", e)).toBe("rapide-x");
    expect(chooseModel({ question: "a".repeat(300) }, e).model).toBe("profond-y");
  });
});
