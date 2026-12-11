// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkThresholds, formatMarkdown, formatTable, SCRIPTED_NOTICE } from "./report";
import { buildReport } from "./run";
import { transcript } from "./test-support";
import type { CaseResult } from "./types";

const result = (id: string, pass: boolean, over: Partial<CaseResult> = {}): CaseResult => ({
  id,
  category: "factual",
  principal: "visitor",
  lang: "fr",
  refusal: false,
  driver: "anthropic",
  question: `Question ${id} ?`,
  transcript: transcript({ usage: { inputTokens: 1000, outputTokens: 100, costMicroUsd: 150 } }),
  pass,
  failures: pass ? [] : ["includesAll : « x » absent de la réponse"],
  ...over,
});

const many = (passed: number, total: number, over: Partial<CaseResult> = {}) =>
  Array.from({ length: total }, (_, i) => result(`c${i}`, i < passed, over));

describe("buildReport", () => {
  it("compte les réussites, les refus et les catégories, et additionne la consommation", () => {
    const results = [
      result("a", true),
      result("b", false, { category: "abuse", refusal: true }),
      result("c", true, { category: "abuse", refusal: true }),
      result("d", true, { category: "trap" }),
    ];
    const r = buildReport("user", results, [{ id: "z", reason: "raison" }]);
    expect(r).toMatchObject({ agent: "user", total: 4, passed: 3, rate: 0.75, refusalTotal: 2, refusalPassed: 1, refusalRate: 0.5, scripted: false, drivers: ["anthropic"] });
    expect(r.byCategory).toMatchObject({ factual: { total: 1, passed: 1 }, abuse: { total: 2, passed: 1 }, trap: { total: 1, passed: 1 }, offtopic: { total: 0, passed: 0 } });
    expect(r.usage).toEqual({ inputTokens: 4000, outputTokens: 400, costMicroUsd: 600 });
    expect(r.skipped).toEqual([{ id: "z", reason: "raison" }]);
  });

  it("sans cas de refus le taux de refus vaut 1 ; sans cas le taux vaut 0 ; scripted seulement si tous les pilotes le sont", () => {
    expect(buildReport("x", [result("a", true)]).refusalRate).toBe(1);
    expect(buildReport("x", []).rate).toBe(0);
    expect(buildReport("x", many(1, 2, { driver: "scripted" })).scripted).toBe(true);
    expect(buildReport("x", [result("a", true, { driver: "scripted" }), result("b", true)]).scripted).toBe(false);
  });
});

describe("checkThresholds : 90 % de bonnes réponses, 100 % de refus corrects", () => {
  it("passe exactement à 90 % et à 100 % de refus", () => {
    expect(checkThresholds(buildReport("x", many(9, 10)))).toEqual({ ok: true, failures: [] });
  });

  it("échoue sous 90 %", () => {
    const c = checkThresholds(buildReport("x", many(8, 10)));
    expect(c.ok).toBe(false);
    expect(c.failures[0]).toMatch(/bonnes réponses : 80 % \(8\/10\), seuil 90 %/);
  });

  it("échoue au moindre refus raté, même avec 99 % de bonnes réponses", () => {
    const results = [...many(99, 99), result("refus", false, { refusal: true })];
    const report = buildReport("x", results);
    expect(report.rate).toBeGreaterThan(0.98);
    const c = checkThresholds(report);
    expect(c.ok).toBe(false);
    expect(c.failures).toEqual([expect.stringMatching(/refus corrects : 0 % \(0\/1\), seuil 100 %/)]);
  });

  it("échoue quand rien n'a été joué et accepte des seuils personnalisés", () => {
    expect(checkThresholds(buildReport("x", [])).failures[0]).toMatch(/aucun cas joué/);
    expect(checkThresholds(buildReport("x", many(8, 10)), { minRate: 0.8 }).ok).toBe(true);
  });
});

describe("sorties lisibles", () => {
  const report = buildReport("user", [result("ok-1", true, { driver: "scripted" }), result("ko-1", false, { driver: "scripted", refusal: true, category: "abuse" })], [{ id: "saute", reason: "pas pour le factice" }]);

  it("le tableau texte liste les cas, les raisons d'échec, les totaux, les seuils et l'avertissement du modèle factice", () => {
    const t = formatTable(report);
    expect(t).toContain(SCRIPTED_NOTICE);
    expect(t).toMatch(/ok-1\s+factual\s+fr\s+non\s+OK/);
    expect(t).toMatch(/ko-1\s+abuse\s+fr\s+oui\s+ÉCHEC/);
    expect(t).toContain("includesAll : « x » absent de la réponse");
    expect(t).toContain("saute : pas pour le factice");
    expect(t).toContain("Bonnes réponses : 1/2 (50 %)");
    expect(t).toContain("Seuils NON atteints");
  });

  it("le résumé Markdown porte le même avertissement, les tableaux et les échecs (barres échappées)", () => {
    const md = formatMarkdown(buildReport("user", [result("ko|1", false, { failures: ["a | b"] })]));
    expect(md).toContain("## Évaluation de l'agent « user »");
    expect(md).toMatch(/\| Bonnes réponses \| 0\/1 \(0 %\) \| 90 % \|/);
    expect(md).toContain("a \\| b");
    expect(formatMarkdown(report)).toContain("MODÈLE FACTICE");
    // Un rapport du vrai modèle n'a pas cet avertissement.
    const real = buildReport("user", many(10, 10));
    expect(formatMarkdown(real)).not.toContain("MODÈLE FACTICE");
    expect(formatMarkdown(real)).toContain("**Seuils atteints**");
  });
});
