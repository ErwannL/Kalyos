import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { games } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { loadDashboard } from "@/lib/dashboard";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { logoutAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const LANG_LABELS = { fr: "Français", en: "Anglais", unknown: "Inconnue" } as const;
const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const jeu = Array.isArray(sp.jeu) ? sp.jeu[0] : sp.jeu;
  const db = getDb();
  const dash = await loadDashboard(db, { gameSlug: jeu || undefined });
  const gameList = await db.select({ slug: games.slug, name: games.name }).from(games).orderBy(asc(games.sortOrder), asc(games.name));
  const selected = dash.game?.slug ?? "";

  return (
    <section className="admin-card admin-wide dashboard">
      <h1>Bonjour {user.name}</h1>
      <p>
        Rôle : <strong>{user.role === "owner" ? "Propriétaire" : "Éditeur"}</strong>
      </p>
      <nav aria-label="Administration">
        <ul>
          <li><Link href="/admin/jeux">Jeux</Link></li>
          <li><Link href="/admin/pages">Pages</Link></li>
          <li><Link href="/admin/medias">Médias</Link></li>
          <li><Link href="/admin/presse">Presse</Link></li>
          <li><Link href="/admin/crashs">Crashs</Link></li>
          <li><Link href="/admin/bugs">Bugs</Link></li>
          <li><Link href="/admin/ascendrya">Ascendrya</Link></li>
          <li><Link href="/admin/abonnements">Abonnements</Link></li>
          <li><Link href="/admin/localize">Localize</Link></li>
        </ul>
      </nav>
      {user.role === "owner" && (
        <p>
          <Link href="/admin/utilisateurs">Gérer les utilisateurs</Link>
          {" · "}
          <Link href="/admin/journal">Journal des consultations</Link>
        </p>
      )}

      <h2>Tableau de bord</h2>
      <form method="get" action="/admin" className="admin-actions dashboard-bar">
        <label>
          Jeu{" "}
          <select name="jeu" defaultValue={selected}>
            <option value="">Tous les jeux</option>
            {gameList.map((g) => (
              <option key={g.slug} value={g.slug}>{g.name}</option>
            ))}
          </select>
        </label>
        <button type="submit">Actualiser</button>
        <span>
          Dernière mise à jour : <time dateTime={dash.generatedAt.toISOString()} data-testid="updated-at">{fmt(dash.generatedAt)}</time>
        </span>
      </form>

      <section aria-labelledby="b-joueurs" data-testid="block-players">
        <h3 id="b-joueurs">Joueurs</h3>
        {dash.players.ok ? (
          <>
            <dl className="admin-stats">
              <div><dt>Actifs (24 h)</dt><dd data-testid="active-1d">{dash.players.data.active.d1}</dd></div>
              <div><dt>Actifs (7 jours)</dt><dd data-testid="active-7d">{dash.players.data.active.d7}</dd></div>
              <div><dt>Actifs (30 jours)</dt><dd data-testid="active-30d">{dash.players.data.active.d30}</dd></div>
            </dl>
            {!dash.players.data.active.sessionsIncluded && <p><small>Avec un jeu filtré, seule l&apos;activité des jetons du jeu est comptée.</small></p>}
            <LineChart
              id="players"
              testId="chart-players"
              title="Joueurs par jour (30 jours)"
              labels={dash.players.data.newByDay.map((d) => d.day)}
              series={[
                { name: "Nouveaux joueurs", color: "#8ab4ff", values: dash.players.data.newByDay.map((d) => d.count) },
                { name: "Joueurs actifs (dernière activité)", color: "#ffd166", dash: "6 4", values: dash.players.data.active.lastActivityByDay.map((d) => d.count) },
              ]}
            />
          </>
        ) : (
          <p role="alert" className="admin-error">{dash.players.error}</p>
        )}
      </section>

      <section aria-labelledby="b-crashs" data-testid="block-crashes">
        <h3 id="b-crashs">Crashs (30 jours)</h3>
        {dash.crashes.ok ? (
          <>
            <BarChart
              testId="chart-crashes"
              title="Rapports de crash par version"
              items={dash.crashes.data.byVersion.map((v) => ({ label: dash.game ? v.appVersion : `${v.gameName} ${v.appVersion}`, value: v.reports }))}
            />
            <h4>Top 5 des groupes ouverts</h4>
            <table data-testid="top-crashes">
              <thead><tr><th scope="col">Groupe</th><th scope="col">Jeu</th><th scope="col">Statut</th><th scope="col">Occurrences</th></tr></thead>
              <tbody>
                {dash.crashes.data.top.map((g) => (
                  <tr key={g.id}>
                    <td><Link href={`/admin/crashs/${g.id}`}>{g.title}</Link></td>
                    <td>{g.gameName}</td>
                    <td>{g.status}</td>
                    <td>{g.count}</td>
                  </tr>
                ))}
                {dash.crashes.data.top.length === 0 && <tr><td colSpan={4}>Aucun groupe ouvert.</td></tr>}
              </tbody>
            </table>
          </>
        ) : (
          <p role="alert" className="admin-error">{dash.crashes.error}</p>
        )}
      </section>

      <section aria-labelledby="b-releases" data-testid="block-releases">
        <h3 id="b-releases">Releases</h3>
        {dash.releases.ok ? (
          <table>
            <thead><tr><th scope="col">Jeu</th><th scope="col">Dernière release</th><th scope="col">Date</th><th scope="col">Type</th></tr></thead>
            <tbody>
              {dash.releases.data.map((r) => (
                <tr key={r.gameId}>
                  <td>{r.gameName}</td>
                  <td>{r.tag ? r.htmlUrl ? <a href={r.htmlUrl}>{r.tag}</a> : r.tag : "Aucune"}</td>
                  <td>{r.publishedAt ? r.publishedAt.toISOString().slice(0, 10) : "—"}</td>
                  <td>{r.tag ? (r.prerelease ? "Pré-release" : "Stable") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p role="alert" className="admin-error">{dash.releases.error}</p>
        )}
      </section>

      <section aria-labelledby="b-prereg" data-testid="block-prereg">
        <h3 id="b-prereg">Préinscriptions Ascendrya</h3>
        {dash.preregistrations.state === "ok" && (
          <dl className="admin-stats">
            <div><dt>Total</dt><dd data-testid="prereg-total">{dash.preregistrations.total}</dd></div>
            <div><dt>7 derniers jours</dt><dd data-testid="prereg-7d">{dash.preregistrations.last7d}</dd></div>
            {(Object.keys(LANG_LABELS) as (keyof typeof LANG_LABELS)[]).map((l) => (
              <div key={l}><dt>{LANG_LABELS[l]}</dt><dd>{dash.preregistrations.state === "ok" ? dash.preregistrations.byLang[l] : 0}</dd></div>
            ))}
          </dl>
        )}
        {dash.preregistrations.state === "not_configured" && <p data-testid="prereg-state">Non configuré.</p>}
        {dash.preregistrations.state === "not_applicable" && <p data-testid="prereg-state">Sans objet pour ce jeu.</p>}
        {dash.preregistrations.state === "error" && <p role="alert" className="admin-error">{dash.preregistrations.message}</p>}
      </section>

      <section aria-labelledby="b-subs" data-testid="block-subscriptions">
        <h3 id="b-subs">Newsletter et préinscriptions</h3>
        {dash.subscriptions.ok ? (
          <table>
            <thead><tr><th scope="col">Liste</th><th scope="col">Confirmés</th><th scope="col">En attente</th></tr></thead>
            <tbody>
              {dash.subscriptions.data.map((c) => (
                <tr key={c.gameId ?? "newsletter"}>
                  <th scope="row">{c.label}</th>
                  <td>{c.confirmed}</td>
                  <td>{c.pending}</td>
                </tr>
              ))}
              {dash.subscriptions.data.length === 0 && <tr><td colSpan={3}>Aucune inscription.</td></tr>}
            </tbody>
          </table>
        ) : (
          <p role="alert" className="admin-error">{dash.subscriptions.error}</p>
        )}
        <p><Link href="/admin/abonnements">Voir les abonnements</Link></p>
      </section>

      <form action={logoutAction}>
        <button type="submit">Se déconnecter</button>
      </form>
    </section>
  );
}
