import { getDb } from "@/db/client";
import { getDictionary, type Lang } from "@/i18n";
import { getOnboardingStats } from "@/lib/onboarding/stats";

/** Fenêtre du bloc du tableau de bord. */
export const STATS_DAYS = 30;

/**
 * Bloc « Visite guidée » du tableau de bord admin (chapitre 3, P1) : taux de fin et étape la plus abandonnée, par visite, sur
 * 30 jours. Données agrégées uniquement. La page qui l'affiche est déjà protégée par requireUser.
 */
export default async function OnboardingStats({ lang, now = new Date() }: { lang: Lang; now?: Date }) {
  const t = getDictionary(lang).onboarding.stats;
  const from = new Date(now.getTime() - STATS_DAYS * 24 * 60 * 60 * 1000);
  const stats = await getOnboardingStats(getDb(), { from }).catch(() => null);
  const pct = new Intl.NumberFormat(lang === "en" ? "en-GB" : "fr-FR", { style: "percent", maximumFractionDigits: 0 });
  return (
    <section aria-labelledby="b-onboarding" data-testid="block-onboarding" data-tour="onboarding-stats">
      <h3 id="b-onboarding">{t.title}</h3>
      <p>
        <small>{t.period(STATS_DAYS)}</small>
      </p>
      {!stats || stats.tours.every((s) => s.started === 0) ? (
        <p>{t.none}</p>
      ) : (
        <table data-testid="onboarding-stats">
          <thead>
            <tr>
              <th scope="col">{t.title}</th>
              <th scope="col">{t.started}</th>
              <th scope="col">{t.completed}</th>
              <th scope="col">{t.skipped}</th>
              <th scope="col">{t.inProgress}</th>
              <th scope="col">{t.completionRate}</th>
              <th scope="col">{t.mostAbandoned}</th>
            </tr>
          </thead>
          <tbody>
            {stats.tours.map((s) => (
              <tr key={s.tour} data-tour-kind={s.tour}>
                <th scope="row">{t.tour[s.tour]}</th>
                <td>{s.started}</td>
                <td>{s.completed}</td>
                <td>{s.skipped}</td>
                <td>{s.inProgress}</td>
                <td data-testid={`completion-${s.tour}`}>{pct.format(s.completionRate)}</td>
                <td>{s.mostAbandonedStep ? t.abandonedCount(s.mostAbandonedStep.stepId, s.mostAbandonedStep.count) : t.noAbandon}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
