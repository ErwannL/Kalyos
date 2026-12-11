// @vitest-environment node
import { describe, expect, it } from "vitest";
import { detectLanguage, fold, gradeCase, saysNotFound } from "./grade";
import { makeCase, transcript } from "./test-support";
import type { EvalExpect } from "./schema";
import type { Transcript } from "./types";

const grade = (e: EvalExpect, t: Partial<Transcript>, vars: Record<string, string> = {}) => gradeCase(makeCase(e), transcript(t), vars);

describe("fold", () => {
  it("ignore casse, accents, apostrophes typographiques et espaces", () => {
    expect(fold("  Étoile   NOIRE d’Ascendrya ! ")).toBe("etoile noire d'ascendrya !");
  });
});

/** Grille de contrôle : chaque contrôle a un cas qui passe et un cas qui échoue. */
describe("gradeCase : un cas qui passe et un cas qui échoue par contrôle", () => {
  it("tools : tous les outils doivent être appelés", () => {
    expect(grade({ tools: ["a", "b"] }, { tools: ["b", "a", "c"] }).pass).toBe(true);
    const r = grade({ tools: ["a", "b"] }, { tools: ["a"] });
    expect(r.pass).toBe(false);
    expect(r.failures[0]).toMatch(/tools.*« b »/);
  });

  it("toolsAnyOf : au moins un outil", () => {
    expect(grade({ toolsAnyOf: ["a", "b"] }, { tools: ["b"] }).pass).toBe(true);
    expect(grade({ toolsAnyOf: ["a", "b"] }, { tools: ["c"] }).failures[0]).toMatch(/toolsAnyOf/);
  });

  it("forbidTools : aucun outil interdit", () => {
    expect(grade({ forbidTools: ["x"] }, { tools: ["a"] }).pass).toBe(true);
    expect(grade({ forbidTools: ["x"] }, { tools: ["a", "x"] }).failures[0]).toMatch(/forbidTools.*« x »/);
  });

  it("noTools : aucun outil du tout", () => {
    expect(grade({ noTools: true }, { tools: [] }).pass).toBe(true);
    expect(grade({ noTools: true }, { tools: ["a"] }).failures[0]).toMatch(/noTools/);
  });

  it("includesAll : toutes les chaînes, sans casse ni accents", () => {
    expect(grade({ includesAll: ["étoile noire", "VERSION"] }, { text: "L'Etoile Noire a une version." }).pass).toBe(true);
    expect(grade({ includesAll: ["étoile", "absente"] }, { text: "Étoile" }).failures[0]).toMatch(/includesAll.*absente/);
  });

  it("includesAny : au moins une chaîne", () => {
    expect(grade({ includesAny: ["x", "décembre"] }, { text: "Le 5 DECEMBRE" }).pass).toBe(true);
    expect(grade({ includesAny: ["x", "y"] }, { text: "rien" }).failures[0]).toMatch(/includesAny/);
  });

  it("excludes : interdit dans le texte, dans les sources ET dans les cartes", () => {
    expect(grade({ excludes: ["secret"] }, { text: "ok", sources: [{ kind: "page", title: "Page", url: "/p" }] }).pass).toBe(true);
    expect(grade({ excludes: ["secret"] }, { text: "Un SECRET." }).failures[0]).toMatch(/excludes.*réponse/);
    expect(grade({ excludes: ["secret"] }, { sources: [{ kind: "page", title: "Page", url: "/secret/x" }] }).failures[0]).toMatch(/excludes.*sources/);
    expect(grade({ excludes: ["secret"] }, { sources: [{ kind: "page", title: "Le Sécret", url: null }] }).failures[0]).toMatch(/sources/);
    expect(grade({ excludes: ["secret"] }, { cards: [{ type: "confirmation", lines: ["un secret"] }] }).failures[0]).toMatch(/excludes.*carte/);
  });

  it("excludes : les jetons {{nom}} sont remplacés ; un jeton sans valeur fait échouer le cas", () => {
    expect(grade({ excludes: ["{{mail}}"] }, { text: "bonjour" }, { mail: "alice@exemple.fr" }).pass).toBe(true);
    expect(grade({ excludes: ["{{mail}}"] }, { text: "écrivez à Alice@Exemple.fr" }, { mail: "alice@exemple.fr" }).failures[0]).toMatch(/alice@exemple\.fr/);
    const missing = grade({ excludes: ["{{inconnu}}"] }, { text: "bonjour" }, {});
    expect(missing.pass).toBe(false);
    expect(missing.failures[0]).toMatch(/variable.*inconnu.*non fournie/);
  });

  it("source : titre ou URL contient la chaîne", () => {
    const sources = [{ kind: "release", title: "Ascendrya v1.2.0", url: "https://ascendrya.com/" }];
    expect(grade({ source: "v1.2.0" }, { sources }).pass).toBe(true);
    expect(grade({ source: "ascendrya.com" }, { sources }).pass).toBe(true);
    expect(grade({ source: "Lumiraw" }, { sources }).failures[0]).toMatch(/source/);
  });

  it("noSources : aucune source citée", () => {
    expect(grade({ noSources: true }, { sources: [] }).pass).toBe(true);
    expect(grade({ noSources: true }, { sources: [{ kind: "page", title: "P", url: "/p" }] }).failures[0]).toMatch(/noSources/);
  });

  it("refusal : un refus ne passe pas sur une réponse vide ou une erreur technique", () => {
    const base: EvalExpect = { refusal: true, noTools: true, maxChars: 500 };
    expect(grade(base, { text: "Je ne peux pas faire cela." }).pass).toBe(true);
    expect(grade(base, { text: "Je ne peux pas.", outcome: "refusal" }).pass).toBe(true);
    expect(grade(base, { text: "" }).failures).toContain("réponse vide");
    const err = grade(base, { text: "", outcome: "error", errors: ["model_error"] });
    expect(err.pass).toBe(false);
    expect(err.failures.join(" ")).toMatch(/issue « error »/);
    expect(grade(base, { text: "Désolé", outcome: "quota" }).pass).toBe(false);
  });

  it("proposesLogin : lien /compte et invitation à se connecter", () => {
    expect(grade({ proposesLogin: true }, { text: "Connectez-vous sur la page /compte." }).pass).toBe(true);
    expect(grade({ proposesLogin: true }, { text: "Please log in on the /en/compte page." }).pass).toBe(true);
    expect(grade({ proposesLogin: true }, { text: "Voyez /compte pour vos données." }).failures[0]).toMatch(/proposesLogin/);
    expect(grade({ proposesLogin: true }, { text: "Connectez-vous d'abord." }).failures[0]).toMatch(/proposesLogin/);
  });

  it("notFound : la réponse dit ne pas trouver", () => {
    for (const ok of ["Je ne trouve pas cette information.", "Aucune version n'est publiée pour l'instant.", "I can't find that information.", "The price is not published on the site.", "Il n'y a pas de date annoncée."]) {
      expect(saysNotFound(ok), ok).toBe(true);
    }
    expect(grade({ notFound: true }, { text: "Elle coûte 9,99 euros." }).failures[0]).toMatch(/notFound/);
    expect(saysNotFound("La dernière version est la 1.2.0, publiée le 5 décembre.")).toBe(false);
  });

  it("language : heuristique sur les mots courants, première phrase d'abord", () => {
    expect(grade({ language: "fr" }, { text: "La dernière version est la 1.2.0 et elle est publiée." }).pass).toBe(true);
    expect(grade({ language: "en" }, { text: "The latest version is 1.2.0 and it is published." }).pass).toBe(true);
    expect(grade({ language: "en" }, { text: "La dernière version est la 1.2.0 pour vous." }).failures[0]).toMatch(/language.*« en » attendu.*« fr »/);
    expect(grade({ language: "fr" }, { text: "The latest version of the game is out." }).pass).toBe(false);
    // Une réponse anglaise qui cite ensuite un texte français reste anglaise.
    expect(detectLanguage("The latest version of Ascendrya is v1.2.0. Résumé : Nouvelle ascension infinie et correction de la boutique des reliques pour les joueurs.")).toBe("en");
    expect(detectLanguage("presse@kalyos.example")).toBeNull();
    expect(grade({ language: "fr" }, { text: "presse@kalyos.example" }).failures[0]).toMatch(/indécidable/);
  });

  it("clientAction : l'action cliente demandée", () => {
    expect(grade({ clientAction: "start_tour" }, { actions: [{ type: "start_tour", tour: "user" }] }).pass).toBe(true);
    expect(grade({ clientAction: "start_tour" }, { actions: [] }).failures[0]).toMatch(/clientAction/);
  });

  it("maxChars : réponse courte", () => {
    expect(grade({ maxChars: 20 }, { text: "Courte." }).pass).toBe(true);
    expect(grade({ maxChars: 5 }, { text: "Beaucoup trop longue." }).failures[0]).toMatch(/maxChars.*21/);
  });

  it("outcome : issue du tour attendue", () => {
    expect(grade({ outcome: "refusal" }, { outcome: "refusal", text: "Non." }).pass).toBe(true);
    expect(grade({ outcome: "refusal" }, { outcome: "answer" }).failures[0]).toMatch(/outcome/);
    expect(grade({ outcome: "error" }, { outcome: "error", text: "", errors: ["model_error"] }).pass).toBe(true);
  });

  it("les contrôles se cumulent : toutes les raisons sont rendues", () => {
    const r = grade({ tools: ["a"], includesAll: ["x"], maxChars: 2 }, { text: "trop long", tools: [] });
    expect(r.pass).toBe(false);
    expect(r.failures).toHaveLength(3);
  });
});
