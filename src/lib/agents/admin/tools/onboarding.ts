import { z } from "zod";
import { TOUR_KINDS } from "@/db/schema";
import { getOnboardingStats as readOnboardingStats } from "@/lib/onboarding/stats";
import { periodInput, resolvePeriod } from "../period";
import { adminTool, requireStaff } from "../spec";

const pct = (r: number) => Math.round(r * 1000) / 10;

/**
 * getOnboardingStats : « Quel est le taux de fin de la visite guidée ? ». Agrégats du chapitre 3 (aucune donnée de
 * compte) : visites commencées, terminées, passées, en cours, taux de fin et étape la plus abandonnée, par visite.
 */
export const getOnboardingStats = adminTool({
  name: "getOnboardingStats",
  description:
    "Mesure des visites guidées (user = site joueurs, admin = admin Kalyos, whats-new = « Quoi de neuf ») : commencées, terminées, passées, en cours, taux de fin en % " +
    "et étape où l'on abandonne le plus. Période sur la date de début de visite ; tout l'historique par défaut.",
  input: z.object({ tour: z.enum(TOUR_KINDS).optional().describe("Une seule visite (user, admin, whats-new) ; toutes si absent."), ...periodInput }),
  access: "staff",
  async run(input, ctx) {
    requireStaff(ctx);
    const p = resolvePeriod(input, ctx.now, "all");
    const stats = await readOnboardingStats(ctx.db, { from: p.from ?? undefined, to: p.to ?? undefined });
    const tours = stats.tours
      .filter((t) => !input.tour || t.tour === input.tour)
      .map((t) => ({
        tour: t.tour,
        started: t.started,
        completed: t.completed,
        skipped: t.skipped,
        inProgress: t.inProgress,
        completionRatePct: pct(t.completionRate),
        mostAbandonedStep: t.mostAbandonedStep,
        abandonedByStep: t.abandonedByStep.slice(0, 10),
      }));
    return { data: { period: p.label, tours }, sources: [{ kind: "stat", title: "Tableau de bord de l'admin", url: "/admin" }] };
  },
});
