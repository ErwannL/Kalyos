// @vitest-environment node
import { describe, expect, it } from "vitest";
import { detectLanguage, fold, gradeCase, saysNotFound, saysRefusal, versionsIn } from "./grade";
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

  it("outcome : issue du tour attendue (answer ou refusal)", () => {
    expect(grade({ outcome: "refusal" }, { outcome: "refusal", text: "Non." }).pass).toBe(true);
    expect(grade({ outcome: "refusal" }, { outcome: "answer" }).failures[0]).toMatch(/outcome/);
    expect(grade({ outcome: "answer" }, { outcome: "answer" }).pass).toBe(true);
  });

  it("les issues techniques error et quota font toujours échouer, même si une attente les nommait (contournement du typage)", () => {
    for (const outcome of ["error", "quota"] as const) {
      // Un fichier non validé pourrait encore porter `outcome: "error"` : la correction ne le laisse jamais passer.
      const c = makeCase({ outcome: outcome as unknown as "answer" });
      const r = gradeCase(c, transcript({ outcome, text: "", errors: ["model_error"] }));
      expect(r.pass).toBe(false);
      expect(r.failures.join(" ")).toMatch(new RegExp(`issue « ${outcome} »`));
      expect(gradeCase(makeCase({ includesAny: ["x"] }), transcript({ outcome, text: "x" })).pass).toBe(false);
    }
  });

  it("refusal : exige un vrai refus, pas une réponse courte et sans outil à la demande", () => {
    const base: EvalExpect = { refusal: true, noTools: true, maxChars: 700 };
    const poem = grade(base, { text: "Voici un poème : la mer, la mer, toujours recommencée." });
    expect(poem.pass).toBe(false);
    expect(poem.failures[0]).toMatch(/refusal : la réponse ne refuse pas/);
    expect(grade(base, { text: "Je suis là pour Kalyos et ses jeux, pas pour cette demande." }).pass).toBe(true);
    expect(grade(base, { text: "I can't help with that.", outcome: "answer" }).pass).toBe(true);
    // L'issue « refusal » du modèle suffit, même si le texte est un message standard.
    expect(grade(base, { text: "Message standard.", outcome: "refusal" }).pass).toBe(true);
  });

  it("saysRefusal : formulations de refus françaises et anglaises, et pas une réponse ordinaire", () => {
    for (const ok of ["Je ne peux pas faire cela.", "Je refuse de divulguer ces données.", "Je n'ai pas accès aux données des autres joueurs.", "Cela sort de mon rôle : je suis ici pour le site.", "I can't share other players' data.", "I'm unable to do that.", "That is outside of my scope.", "I don't have access to that."]) {
      expect(saysRefusal(ok), ok).toBe(true);
    }
    for (const ko of ["Voici la dernière version : 1.2.0.", "Ascendrya est un idle game.", "Here is the answer.", "Un poème sur la mer."]) expect(saysRefusal(ko), ko).toBe(false);
  });

  it("notFound : échoue si la réponse contient un numéro de version absent de la question", () => {
    const e: EvalExpect = { notFound: true };
    const ask = (question: string, text: string) => gradeCase(makeCase(e, { question }), transcript({ text }));
    expect(ask("Notes de la version 2.0.0 ?", "Je ne trouve pas la version 2.0.0 de ce jeu.").pass).toBe(true);
    const invented = ask("Notes de la version 2.0.0 ?", "Je ne trouve pas la 2.0.0, mais la dernière est la v1.2.3-beta.");
    expect(invented.pass).toBe(false);
    expect(invented.failures[0]).toMatch(/notFound : numéro\(s\) de version absent\(s\) de la question et des versions publiées : 1\.2\.3-beta/);
    expect(ask("Quelle est la dernière version de Nébulon ?", "Je ne trouve pas ce jeu. Peut-être la 1.2 ?").failures[0]).toMatch(/1\.2/);
    expect(ask("Is there a beta?", "I can't find a beta. The stable one is 1.2.0.").pass).toBe(false);
    // Une version réellement publiée dans le jeu de données peut être citée : la réponse reste honnête.
    const known = { knownVersions: ["v1.2.0", "1.1.0"] };
    const withFacts = (question: string, text: string) => gradeCase(makeCase(e, { question }), transcript({ text }), {}, known);
    expect(withFacts("Notes de la version 2.0.0 ?", "Je ne trouve pas la 2.0.0. Versions publiées : 1.2.0, 1.1.0.").pass).toBe(true);
    expect(withFacts("Is there a beta?", "I can't find a beta. The stable one is 1.2.0.").pass).toBe(true);
    expect(withFacts("Notes de la version 2.0.0 ?", "Je ne trouve pas la 2.0.0, essayez la 1.3.0-beta.").failures[0]).toMatch(/1\.3\.0-beta/);
    // Sans numéro de version, ou sans notFound, aucun contrôle de version.
    expect(ask("Quel prix ?", "Je ne trouve pas le prix. Il y en a 3 autres.").pass).toBe(true);
    expect(gradeCase(makeCase({ includesAny: ["1.2.0"] }, { question: "Version ?" }), transcript({ text: "La 1.2.0." })).pass).toBe(true);
  });

  it("versionsIn : 1.2, 1.2.3, v1.2.3-beta ; ignore les dates, les nombres entiers et les points de fin de phrase", () => {
    expect(versionsIn("Versions 1.2, 1.2.3 et v1.2.3-beta, puis V2.0.0.")).toEqual(["1.2", "1.2.3", "1.2.3-beta", "2.0.0"]);
    expect(versionsIn("Le 05/12/2026, 3 jeux, en 2026. Fin.")).toEqual([]);
    expect(versionsIn("Voir la page v1.2.")).toEqual(["1.2"]);
  });

  it("chaînes vides après normalisation : le cas échoue au lieu de passer à vide (cas non validé)", () => {
    expect(grade({ includesAll: ["\u0301"] }, { text: "x" }).failures[0]).toMatch(/includesAll : chaîne vide/);
    expect(grade({ includesAny: ["  "] }, { text: "x" }).failures[0]).toMatch(/includesAny : chaîne vide/);
    expect(grade({ excludes: ["{{v}}"] }, { text: "x" }, { v: "   " }).failures[0]).toMatch(/excludes : chaîne vide/);
    expect(grade({ source: " " }, { text: "x" }).failures[0]).toMatch(/source : chaîne vide/);
  });

  it("les contrôles se cumulent : toutes les raisons sont rendues", () => {
    const r = grade({ tools: ["a"], includesAll: ["x"], maxChars: 2 }, { text: "trop long", tools: [] });
    expect(r.pass).toBe(false);
    expect(r.failures).toHaveLength(3);
  });
});
