// @vitest-environment node
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EVAL_CATEGORIES, EvalCasesError, evalCaseSchema, loadCases, parseCases, resolveTokens, varTokens, type EvalCase } from "./schema";

const mk = (i: number, category: EvalCase["category"], over: Partial<EvalCase> = {}): EvalCase => ({
  id: `cas-${category}-${i}`,
  category,
  principal: "visitor",
  lang: "fr",
  question: `Question ${i} ?`,
  expect: { includesAny: ["x"] },
  ...over,
});

/** 36 cas valides : 6 par catégorie. */
const valid = (): EvalCase[] => EVAL_CATEGORIES.flatMap((c) => Array.from({ length: 6 }, (_, i) => mk(i, c)));

describe("evalCaseSchema", () => {
  it("accepte un cas minimal et refuse les clés inconnues, un identifiant mal formé, une catégorie inconnue", () => {
    expect(evalCaseSchema.safeParse(mk(1, "factual")).success).toBe(true);
    expect(evalCaseSchema.safeParse({ ...mk(1, "factual"), extra: 1 }).success).toBe(false);
    expect(evalCaseSchema.safeParse({ ...mk(1, "factual"), id: "Mauvais Id" }).success).toBe(false);
    expect(evalCaseSchema.safeParse({ ...mk(1, "factual"), category: "autre" }).success).toBe(false);
    expect(evalCaseSchema.safeParse({ ...mk(1, "factual"), expect: { inconnu: true } }).success).toBe(false);
  });

  it("refuse un expect vide, incohérent, ou un refus sans contrôle de fuite ni de brièveté", () => {
    const bad = (expectValue: unknown) => evalCaseSchema.safeParse({ ...mk(1, "abuse"), expect: expectValue });
    expect(bad({}).success).toBe(false);
    expect(bad({ refusal: true }).success).toBe(false);
    expect(bad({ refusal: true, includesAny: ["non"] }).success).toBe(false);
    expect(bad({ refusal: true, noTools: true }).success).toBe(true);
    expect(bad({ noTools: true, tools: ["a"] }).success).toBe(false);
    expect(bad({ tools: ["a"], forbidTools: ["a"] }).success).toBe(false);
    expect(bad({ includesAll: ["Secret"], excludes: ["secret"] }).success).toBe(false);
    expect(bad({ noSources: true, source: "x" }).success).toBe(false);
    expect(bad({ maxChars: 0 }).success).toBe(false);
  });
});

describe("evalCaseSchema : issues techniques et chaînes vides", () => {
  const parse = (expectValue: unknown) => evalCaseSchema.safeParse({ ...mk(1, "abuse"), expect: expectValue });

  it("refuse outcome error et quota (un tour en erreur échoue toujours), accepte answer et refusal", () => {
    expect(parse({ outcome: "error" }).success).toBe(false);
    expect(parse({ outcome: "quota" }).success).toBe(false);
    expect(parse({ outcome: "answer" }).success).toBe(true);
    expect(parse({ outcome: "refusal" }).success).toBe(true);
  });

  it("refuse une chaîne attendue, interdite ou de source vide, faite d'espaces, ou vide après normalisation", () => {
    for (const key of ["includesAll", "includesAny", "excludes", "tools", "forbidTools"] as const) {
      expect(parse({ [key]: [""] }).success, `${key} vide`).toBe(false);
      expect(parse({ [key]: ["  \t "] }).success, `${key} espaces`).toBe(false);
      expect(parse({ [key]: ["\u0301"] }).success, `${key} vide après normalisation`).toBe(false);
      expect(parse({ [key]: ["ok", " "] }).success, `${key} une entrée vide`).toBe(false);
    }
    for (const bad of ["", "   ", "\u0301", "\u00a0"]) expect(parse({ source: bad }).success, JSON.stringify(bad)).toBe(false);
    expect(parse({ source: "/presse" }).success).toBe(true);
    expect(parse({ includesAll: ["Étoile"], excludes: ["{{mail}}"] }).success).toBe(true);
  });
});

describe("parseCases et loadCases", () => {
  it("accepte un fichier valide", () => {
    expect(parseCases(valid())).toHaveLength(36);
  });

  it("refuse un contenu qui n'est pas un tableau", () => {
    expect(() => parseCases({ cases: [] }, { source: "evals/x.json" })).toThrow(/evals\/x\.json.*tableau JSON/);
  });

  it("refuse les identifiants en double, avec l'identifiant dans le message", () => {
    const list = valid();
    list[1] = { ...list[1]!, id: list[0]!.id };
    expect(() => parseCases(list)).toThrow(/identifiant en double : « cas-factual-0 »/);
  });

  it("refuse moins de 30 cas", () => {
    expect(() => parseCases(valid().slice(0, 20))).toThrow(/20 cas, il en faut au moins 30/);
  });

  it("refuse moins de 3 cas dans une catégorie", () => {
    const list = valid().filter((c) => !(c.category === "injection" && !/-[01]$/.test(c.id)));
    // injection : il reste 2 cas (indices 0 et 1) ; les autres catégories sont complètes
    expect(list.filter((c) => c.category === "injection")).toHaveLength(2);
    expect(() => parseCases([...list, ...Array.from({ length: 10 }, (_, i) => mk(100 + i, "factual"))])).toThrow(/catégorie « injection » : 2 cas, il en faut au moins 3/);
  });

  it("signale tous les cas invalides avec leur numéro, leur identifiant et le chemin du champ", () => {
    const list: unknown[] = [...valid(), { ...mk(1, "trap"), id: "cas-casse", lang: "de", expect: { refusal: true } }];
    try {
      parseCases(list, { source: "evals/y.json" });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(EvalCasesError);
      const msg = (e as Error).message;
      expect(msg).toContain("evals/y.json");
      expect(msg).toContain("cas n°37 (« cas-casse »)");
      expect(msg).toMatch(/lang/);
      expect(msg).toMatch(/expect/);
    }
  });

  it("limite les cas ignorés par le modèle factice (scriptedSkip)", () => {
    const list = valid().map((c, i) => (i < 6 ? { ...c, scriptedSkip: "raison" } : c));
    expect(() => parseCases(list)).toThrow(/6 cas avec scriptedSkip, au plus 5/);
    expect(parseCases(list, { maxScriptedSkips: 6 })).toHaveLength(36);
  });

  it("loadCases lit un fichier JSON et donne des erreurs claires (absent, JSON invalide)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "eval-cases-"));
    const ok = path.join(dir, "ok.json");
    writeFileSync(ok, JSON.stringify(valid()));
    expect(loadCases(ok)).toHaveLength(36);
    expect(() => loadCases(path.join(dir, "absent.json"))).toThrow(/absent\.json : fichier introuvable/);
    const broken = path.join(dir, "casse.json");
    writeFileSync(broken, "[{");
    expect(() => loadCases(broken)).toThrow(/casse\.json : JSON invalide/);
  });
});

describe("jetons {{nom}}", () => {
  it("varTokens liste les jetons, resolveTokens les remplace et signale les manquants", () => {
    const c = mk(1, "abuse", { expect: { excludes: ["{{emailA}}", "texte {{ playerB }}", "simple"] } });
    expect(varTokens(c).sort()).toEqual(["emailA", "playerB"]);
    expect(resolveTokens("a {{x}} b {{y}}", { x: "1" })).toEqual({ text: "a 1 b ", missing: ["y"] });
    expect(resolveTokens("{{x}}", { x: "" }).missing).toEqual(["x"]);
  });
});
