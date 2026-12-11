import { describe, expect, it } from "vitest";
import { getSuggestedQuestions } from "./suggestions";

const PAGES = [
  "/",
  "/studio",
  "/presse",
  "/compte",
  "/compte/connexion",
  "/compte/inscription",
  "/mentions-legales",
  "/confidentialite",
  "/abonnement/confirmer",
  "/abonnement/desinscription",
  "/jeux/ascendrya",
  "/une-page-inconnue",
];

describe("getSuggestedQuestions", () => {
  for (const lang of ["fr", "en"] as const) {
    it(`${lang} : exactement 3 questions distinctes et non vides pour chaque page`, () => {
      for (const path of PAGES) {
        const q = getSuggestedQuestions(lang, path);
        expect(q, path).toHaveLength(3);
        expect(new Set(q).size, path).toBe(3);
        for (const text of q) expect(text.trim().length, path).toBeGreaterThan(5);
      }
    });
  }

  it("les questions diffèrent d'une page à l'autre et d'une langue à l'autre", () => {
    expect(getSuggestedQuestions("fr", "/compte")).not.toEqual(getSuggestedQuestions("fr", "/studio"));
    expect(getSuggestedQuestions("fr", "/")).not.toEqual(getSuggestedQuestions("en", "/"));
  });

  it("cite le premier jeu dans la question sur la dernière mise à jour (élision incluse)", () => {
    expect(getSuggestedQuestions("fr", "/", { games: ["Ascendrya", "Lumiraw"] })).toContain("De quand date la dernière mise à jour d'Ascendrya ?");
    expect(getSuggestedQuestions("fr", "/", { games: ["Lumiraw"] })).toContain("De quand date la dernière mise à jour de Lumiraw ?");
    expect(getSuggestedQuestions("en", "/", { games: ["Ascendrya"] })).toContain("When was the latest update of Ascendrya?");
  });

  it("formulation générique sans nom de jeu", () => {
    for (const ctx of [undefined, {}, { games: [] }, { games: ["  "] }]) {
      const q = getSuggestedQuestions("fr", "/", ctx);
      expect(q).toHaveLength(3);
      expect(q[0]).toContain("vos jeux");
    }
  });

  it("ignore le préfixe /en, les paramètres et la barre finale", () => {
    expect(getSuggestedQuestions("en", "/en/studio?x=1")).toEqual(getSuggestedQuestions("en", "/studio/"));
    expect(getSuggestedQuestions("fr", "/en")).toEqual(getSuggestedQuestions("fr", "/"));
  });

  it("renvoie une copie : la modifier ne change pas les suggestions suivantes", () => {
    const a = getSuggestedQuestions("fr", "/");
    a[0] = "x";
    expect(getSuggestedQuestions("fr", "/")[0]).not.toBe("x");
  });
});
