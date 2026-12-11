/**
 * Mesure de l'onboarding (chapitre 3, P1) : taux de fin de visite et étape abandonnée. Lu par le tableau de bord admin et
 * par l'outil `getOnboardingStats` de l'agent admin. Données agrégées uniquement (aucun compte n'est nommé).
 */
import { and, gte, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { TOUR_KINDS, onboardingProgress, type TourKind } from "@/db/schema";

export type StepCount = { stepId: string; count: number };

export type TourStats = {
  tour: TourKind;
  /** Visites commencées sur la période (date de début). */
  started: number;
  completed: number;
  skipped: number;
  /** En cours ou fermées en route (reprise possible). */
  inProgress: number;
  /** completed / started, entre 0 et 1 (0 si aucune visite). */
  completionRate: number;
  /** Étape où l'on a passé ou fermé la visite, la plus fréquente d'abord. */
  abandonedByStep: StepCount[];
  mostAbandonedStep: StepCount | null;
};

export type OnboardingStats = { period: { from: string | null; to: string | null }; tours: TourStats[] };

/** `from` inclus, `to` exclu (dates de début de visite). Sans borne : tout l'historique. */
export async function getOnboardingStats(db: Db, opts: { from?: Date; to?: Date } = {}): Promise<OnboardingStats> {
  const where = and(
    opts.from ? gte(onboardingProgress.startedAt, opts.from) : undefined,
    opts.to ? lt(onboardingProgress.startedAt, opts.to) : undefined,
  );
  const rows = await db
    .select({ tour: onboardingProgress.tour, status: onboardingProgress.status, stepId: onboardingProgress.stepId })
    .from(onboardingProgress)
    .where(where);
  const tours = TOUR_KINDS.map((tour): TourStats => {
    const mine = rows.filter((r) => r.tour === tour);
    const completed = mine.filter((r) => r.status === "completed").length;
    const skipped = mine.filter((r) => r.status === "skipped").length;
    const abandoned = new Map<string, number>();
    for (const r of mine) if (r.status === "skipped" || r.status === "paused") abandoned.set(r.stepId, (abandoned.get(r.stepId) ?? 0) + 1);
    const abandonedByStep = [...abandoned.entries()]
      .map(([stepId, count]) => ({ stepId, count }))
      .sort((a, b) => b.count - a.count || a.stepId.localeCompare(b.stepId));
    return {
      tour,
      started: mine.length,
      completed,
      skipped,
      inProgress: mine.length - completed - skipped,
      completionRate: mine.length ? completed / mine.length : 0,
      abandonedByStep,
      mostAbandonedStep: abandonedByStep[0] ?? null,
    };
  });
  return { period: { from: opts.from?.toISOString() ?? null, to: opts.to?.toISOString() ?? null }, tours };
}
