import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { games } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { loadDashboard } from "@/lib/dashboard";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { AgentFeedbackBlock } from "./_components/AgentFeedbackBlock";
import { logoutAction } from "./actions";
import LocaleForm from "./LocaleForm";
import OnboardingStats from "@/components/onboarding/OnboardingStats";
import GithubConsentForm from "./GithubConsentForm";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.dashboard);

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const lang = user.locale;
  const t = adminT(lang);
  const d = t.dashboard;
  const langLabels = { fr: d.prereg.langFr, en: d.prereg.langEn, unknown: d.prereg.langUnknown } as const;
  const sp = await searchParams;
  const jeu = Array.isArray(sp.jeu) ? sp.jeu[0] : sp.jeu;
  const db = getDb();
  const dash = await loadDashboard(db, { gameSlug: jeu || undefined });
  const gameList = await db.select({ slug: games.slug, name: games.name }).from(games).orderBy(asc(games.sortOrder), asc(games.name));
  const selected = dash.game?.slug ?? "";

  return (
    <section className="admin-card admin-wide dashboard">
      <h1>{d.hello(user.name)}</h1>
      <p>
        {d.role} : <strong>{user.role === "owner" ? t.common.owner : t.common.editor}</strong>
      </p>
      <nav aria-label={t.common.nav}>
        <ul>
          <li><Link href="/admin/jeux">{d.sections.games}</Link></li>
          <li><Link href="/admin/pages">{d.sections.pages}</Link></li>
          <li><Link href="/admin/medias">{d.sections.media}</Link></li>
          <li><Link href="/admin/presse">{d.sections.press}</Link></li>
          <li><Link href="/admin/crashs">{d.sections.crashes}</Link></li>
          <li><Link href="/admin/bugs">{d.sections.bugs}</Link></li>
          <li><Link href="/admin/ascendrya">{d.sections.ascendrya}</Link></li>
          <li><Link href="/admin/abonnements">{d.sections.subscriptions}</Link></li>
          <li><Link href="/admin/localize">{d.sections.localize}</Link></li>
          <li><Link href="/admin/liens-github">{d.sections.githubLinks}</Link></li>
        </ul>
      </nav>
      <p>
        {user.role === "owner" && (
          <>
            <Link href="/admin/utilisateurs">{d.users}</Link>
            {" · "}
            <Link href="/admin/journal">{d.journal}</Link>
            {" · "}
          </>
        )}
        <Link href="/admin/historique">{d.history}</Link>
        {" · "}
        <Link href="/admin/agent" data-tour="admin-agent">{d.agent}</Link>
      </p>
      <LocaleForm lang={lang} />
      <GithubConsentForm lang={lang} login={user.githubVerifiedAt ? user.githubUsername : null} isPublic={user.githubPublic} />

      <h2>{d.title}</h2>
      <form method="get" action="/admin" className="admin-actions dashboard-bar">
        <label>
          {t.common.game}{" "}
          <select name="jeu" defaultValue={selected}>
            <option value="">{d.allGames}</option>
            {gameList.map((g) => (
              <option key={g.slug} value={g.slug}>{g.name}</option>
            ))}
          </select>
        </label>
        <button type="submit">{d.refresh}</button>
        <span>
          {d.lastUpdate} <time dateTime={dash.generatedAt.toISOString()} data-testid="updated-at">{fmt(dash.generatedAt)}</time>
        </span>
      </form>

      <section aria-labelledby="b-joueurs" data-testid="block-players">
        <h3 id="b-joueurs">{d.players.title}</h3>
        {dash.players.ok ? (
          <>
            <dl className="admin-stats">
              <div><dt>{d.players.active1d}</dt><dd data-testid="active-1d">{dash.players.data.active.d1}</dd></div>
              <div><dt>{d.players.active7d}</dt><dd data-testid="active-7d">{dash.players.data.active.d7}</dd></div>
              <div><dt>{d.players.active30d}</dt><dd data-testid="active-30d">{dash.players.data.active.d30}</dd></div>
            </dl>
            {!dash.players.data.active.sessionsIncluded && <p><small>{d.players.filteredNote}</small></p>}
            <LineChart
              id="players"
              lang={lang}
              testId="chart-players"
              title={d.players.chartTitle}
              labels={dash.players.data.newByDay.map((d) => d.day)}
              series={[
                { name: d.players.newPlayers, color: "#ff4a1c", values: dash.players.data.newByDay.map((d) => d.count) },
                { name: d.players.activePlayers, color: "#b6ff3b", dash: "6 4", values: dash.players.data.active.lastActivityByDay.map((d) => d.count) },
              ]}
            />
          </>
        ) : (
          <p role="alert" className="admin-error">{dash.players.error}</p>
        )}
      </section>

      <section aria-labelledby="b-crashs" data-testid="block-crashes">
        <h3 id="b-crashs">{d.crashes.title}</h3>
        {dash.crashes.ok ? (
          <>
            <BarChart
              testId="chart-crashes"
              lang={lang}
              title={d.crashes.chartTitle}
              items={dash.crashes.data.byVersion.map((v) => ({ label: dash.game ? v.appVersion : `${v.gameName} ${v.appVersion}`, value: v.reports }))}
            />
            <h4>{d.crashes.top}</h4>
            <table data-testid="top-crashes">
              <thead><tr><th scope="col">{d.crashes.group}</th><th scope="col">{t.common.game}</th><th scope="col">{t.common.status}</th><th scope="col">{d.crashes.occurrences}</th></tr></thead>
              <tbody>
                {dash.crashes.data.top.map((g) => (
                  <tr key={g.id}>
                    <td><Link href={`/admin/crashs/${g.id}`}>{g.title}</Link></td>
                    <td>{g.gameName}</td>
                    <td>{t.crashes.statuses[g.status] ?? g.status}</td>
                    <td>{g.count}</td>
                  </tr>
                ))}
                {dash.crashes.data.top.length === 0 && <tr><td colSpan={4}>{d.crashes.none}</td></tr>}
              </tbody>
            </table>
          </>
        ) : (
          <p role="alert" className="admin-error">{dash.crashes.error}</p>
        )}
      </section>

      <section aria-labelledby="b-releases" data-testid="block-releases">
        <h3 id="b-releases">{d.releases.title}</h3>
        {dash.releases.ok ? (
          <table>
            <thead><tr><th scope="col">{t.common.game}</th><th scope="col">{d.releases.latest}</th><th scope="col">{d.releases.date}</th><th scope="col">{d.releases.type}</th></tr></thead>
            <tbody>
              {dash.releases.data.map((r) => (
                <tr key={r.gameId}>
                  <td>{r.gameName}</td>
                  <td>{r.tag ? r.htmlUrl ? <a href={r.htmlUrl}>{r.tag}</a> : r.tag : d.releases.noneYet}</td>
                  <td>{r.publishedAt ? r.publishedAt.toISOString().slice(0, 10) : "—"}</td>
                  <td>{r.tag ? (r.prerelease ? d.releases.prerelease : d.releases.stable) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p role="alert" className="admin-error">{dash.releases.error}</p>
        )}
      </section>

      <section aria-labelledby="b-prereg" data-testid="block-prereg">
        <h3 id="b-prereg">{d.prereg.title}</h3>
        {dash.preregistrations.state === "ok" && (
          <dl className="admin-stats">
            <div><dt>{d.prereg.total}</dt><dd data-testid="prereg-total">{dash.preregistrations.total}</dd></div>
            <div><dt>{d.prereg.last7d}</dt><dd data-testid="prereg-7d">{dash.preregistrations.last7d}</dd></div>
            {(Object.keys(langLabels) as (keyof typeof langLabels)[]).map((l) => (
              <div key={l}><dt>{langLabels[l]}</dt><dd>{dash.preregistrations.state === "ok" ? dash.preregistrations.byLang[l] : 0}</dd></div>
            ))}
          </dl>
        )}
        {dash.preregistrations.state === "not_configured" && <p data-testid="prereg-state">{d.prereg.notConfigured}</p>}
        {dash.preregistrations.state === "not_applicable" && <p data-testid="prereg-state">{d.prereg.notApplicable}</p>}
        {dash.preregistrations.state === "error" && <p role="alert" className="admin-error">{dash.preregistrations.message}</p>}
      </section>

      <section aria-labelledby="b-subs" data-testid="block-subscriptions">
        <h3 id="b-subs">{d.subs.title}</h3>
        {dash.subscriptions.ok ? (
          <table>
            <thead><tr><th scope="col">{d.subs.list}</th><th scope="col">{d.subs.confirmed}</th><th scope="col">{d.subs.pending}</th></tr></thead>
            <tbody>
              {dash.subscriptions.data.map((c) => (
                <tr key={c.gameId ?? "newsletter"}>
                  <th scope="row">{c.gameId === null ? d.subs.newsletter : c.label}</th>
                  <td>{c.confirmed}</td>
                  <td>{c.pending}</td>
                </tr>
              ))}
              {dash.subscriptions.data.length === 0 && <tr><td colSpan={3}>{d.subs.none}</td></tr>}
            </tbody>
          </table>
        ) : (
          <p role="alert" className="admin-error">{dash.subscriptions.error}</p>
        )}
        <p><Link href="/admin/abonnements">{d.subs.see}</Link></p>
      </section>

      {/* Mesure de la visite guidée (chapitre 3) : taux de fin et étape la plus abandonnée. */}
      <OnboardingStats lang={lang} />
      <AgentFeedbackBlock lang={lang} role={user.role} />

      <form action={logoutAction}>
        <button type="submit">{d.logout}</button>
      </form>
    </section>
  );
}
