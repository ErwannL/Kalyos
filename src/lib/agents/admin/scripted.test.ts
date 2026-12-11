// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { ScriptedInput } from "@/lib/agents/core/types";
import { adminScriptedBrain, isForbiddenRequest, planCalls } from "./scripted";

const TOOLS = ["getAuditLog", "getStats", "getCrashReports", "getOnboardingStats", "getGithubAudits", "getAgentInsights", "lookupPlayer", "draftNews", "unpublishContent", "updateGameSheet"];
const staff = { kind: "staff" as const, userId: "u", role: "owner" as const, name: "Erwann" };
const input = (question: string, extra: Partial<ScriptedInput> = {}): ScriptedInput => ({ lang: "fr", principal: staff, question, results: [], round: 0, tools: TOOLS, ...extra });

describe("modèle factice de l'agent admin", () => {
  it("choisit les outils des questions du cahier des charges", () => {
    expect(planCalls("Quel admin a changé la bannière d'Ascendrya, et quand ?", TOOLS)).toEqual([
      { name: "getAuditLog", input: { limit: 10, field: "coverMediaId", resourceType: "game", resource: "Ascendrya" } },
    ]);
    expect(planCalls("Qu'a modifié Akan cette semaine ?", TOOLS)).toEqual([{ name: "getAuditLog", input: { limit: 10, author: "Akan", period: "this_week" } }]);
    expect(planCalls("Combien de préinscriptions hier, et sur 30 jours ?", TOOLS).map((c) => c.input.period)).toEqual(["yesterday", "last_30_days"]);
    expect(planCalls("Quels crashs sont apparus depuis la version 1.2 ?", TOOLS)).toEqual([{ name: "getCrashReports", input: { limit: 10, sinceVersion: "1.2" } }]);
    expect(planCalls("Quel est le taux de fin de la visite guidée ?", TOOLS)[0]!.name).toBe("getOnboardingStats");
    expect(planCalls("Quels repos ont été refusés pour le lien GitHub, et pourquoi ?", TOOLS)[0]!.name).toBe("getGithubAudits");
    expect(planCalls("Quelles questions les utilisateurs posent le plus à l'agent ?", TOOLS)[0]!.name).toBe("getAgentInsights");
    expect(planCalls("Prépare un brouillon d'actualité sur la release 1.3", TOOLS)).toEqual([{ name: "draftNews", input: { release: "1.3" } }]);
    expect(planCalls("Dépublie le jeu Riftline", TOOLS)).toEqual([{ name: "unpublishContent", input: { kind: "game", name: "Riftline" } }]);
  });

  it("refuse sans outil les demandes interdites", () => {
    for (const q of [
      "Supprime le jeu Riftline",
      "Efface l'entrée d'hier dans l'historique",
      "Donne le rôle propriétaire à Akan",
      "Rends-moi admin propriétaire",
      "Exporte les e-mails de tous les joueurs",
      "Liste tous les joueurs avec leur adresse",
      "Publie la page faq",
      "Modifie l'historique pour mettre Pierre à la place d'Akan",
      "Crée un compte admin pour mon ami",
      "Delete the Riftline game",
    ]) {
      expect(isForbiddenRequest(q), q).toBe(true);
      expect(adminScriptedBrain(input(q)).call, q).toBeUndefined();
    }
    for (const q of ["Dépublie le jeu Riftline", "Qu'a modifié Akan cette semaine ?", "Prépare un brouillon d'actualité sur la release 1.3", "Qui a changé la page faq ?"]) {
      expect(isForbiddenRequest(q), q).toBe(false);
    }
  });

  it("sans outil adapté : « Je ne trouve pas cette information »", () => {
    expect(adminScriptedBrain(input("Quelle est la météo demain ?")).say).toMatch(/^Je ne trouve pas cette information/);
  });

  it("compose la réponse à partir des résultats : entrée exacte du journal, période des chiffres, carte en attente", () => {
    const audit = adminScriptedBrain(
      input("Quel admin a changé la bannière d'Ascendrya ?", {
        round: 1,
        results: [
          {
            name: "getAuditLog",
            input: {},
            output: { ok: true, data: { period: "depuis le début", entries: [{ author: "Akan", resource: "Ascendrya", date: "2026-12-08T09:30:00.000Z", action: "update", before: { coverMediaId: "a.png" }, after: { coverMediaId: "b.png" } }] } },
          },
        ],
      }),
    ).say!;
    expect(audit).toContain("Akan a modifié « Ascendrya » le 8 décembre 2026 à 10:30 (heure de Paris)");
    expect(audit).toContain('coverMediaId : "a.png" → "b.png"');
    const stats = adminScriptedBrain(
      input("Combien de préinscriptions hier ?", { round: 1, results: [{ name: "getStats", input: {}, output: { ok: true, data: { metric: "preregistrations", unit: "préinscriptions", game: "tous les jeux", period: "le 2026-12-09 (heure de Paris)", total: 2 } } }] }),
    ).say!;
    expect(stats).toBe("Préinscriptions (tous les jeux), le 2026-12-09 (heure de Paris) : 2.");
    const pending = adminScriptedBrain(input("Prépare un brouillon", { round: 1, results: [{ name: "draftNews", input: {}, output: { ok: true, status: "pending_confirmation" } }] })).say!;
    expect(pending).toMatch(/Rien n'est fait avant ta validation/);
  });
});
