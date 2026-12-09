import Link from "next/link";
import { getDb } from "@/db/client";
import { CRASH_STATUSES } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { listAllGames } from "@/lib/content/games";
import { CRASH_SORTS, crashCountsByVersion, crashStatusSchema, listCrashGroups, type CrashSort } from "@/lib/crash/queries";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { setCrashStatusAction } from "./actions";

export const generateMetadata = adminMetadata((t) => t.meta.crashes);

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

type Search = { jeu?: string; version?: string; statut?: string; tri?: string };

export default async function AdminCrashsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const c18 = t.crashes;
  const statusLabel = (s: string) => c18.statuses[s] ?? s;
  const sp = await searchParams;
  const db = getDb();
  const status = crashStatusSchema.safeParse(sp.statut);
  const sort: CrashSort = CRASH_SORTS.find((s) => s === sp.tri) ?? "recent";
  const filters = {
    gameId: sp.jeu || undefined,
    version: sp.version?.trim() || undefined,
    status: status.success ? status.data : undefined,
    sort,
  };
  const [games, groups, byVersion] = await Promise.all([
    listAllGames(db),
    listCrashGroups(db, filters),
    crashCountsByVersion(db, { gameId: filters.gameId }),
  ]);
  return (
    <section className="admin-card admin-wide">
      <h1>{c18.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      <form method="get" className="admin-form" aria-label={c18.filters}>
        <label htmlFor="jeu">{t.common.game}</label>
        <select id="jeu" name="jeu" defaultValue={sp.jeu ?? ""}>
          <option value="">{t.common.all}</option>
          {games.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <label htmlFor="version">{t.common.version}</label>
        <input id="version" name="version" defaultValue={sp.version ?? ""} maxLength={64} />
        <label htmlFor="statut">{t.common.status}</label>
        <select id="statut" name="statut" defaultValue={status.success ? status.data : ""}>
          <option value="">{t.common.all}</option>
          {CRASH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </select>
        <label htmlFor="tri">{c18.sort}</label>
        <select id="tri" name="tri" defaultValue={sort}>
          <option value="recent">{c18.sortRecent}</option>
          <option value="compteur">{c18.sortCount}</option>
        </select>
        <button type="submit">{t.common.filter}</button>
      </form>

      <h2>{c18.groups}</h2>
      {groups.length === 0 ? (
        <p>{c18.noneForCriteria}</p>
      ) : (
        <table>
          <caption className="sr-only">{c18.groupsCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{c18.crash}</th>
              <th scope="col">{t.common.game}</th>
              <th scope="col">{c18.occurrences}</th>
              <th scope="col">{c18.last}</th>
              <th scope="col">{t.common.status}</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.id}>
                <th scope="row">
                  <Link href={`/admin/crashs/${g.id}`}>{g.title}</Link>
                </th>
                <td>{g.gameName}</td>
                <td>{g.count}</td>
                <td>{fmt(g.lastSeenAt)}</td>
                <td>
                  <form action={setCrashStatusAction} className="admin-actions">
                    <input type="hidden" name="id" value={g.id} />
                    <select name="status" defaultValue={g.status} aria-label={c18.statusOf(g.title)}>
                      {CRASH_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {statusLabel(s)}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="secondary">
                      {c18.change}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>{c18.byVersion}</h2>
      {byVersion.length === 0 ? (
        <p>{c18.noData}</p>
      ) : (
        <table data-testid="by-version">
          <caption className="sr-only">{c18.byVersionCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{t.common.game}</th>
              <th scope="col">{t.common.version}</th>
              <th scope="col">{c18.reports}</th>
              <th scope="col">{c18.groupsCount}</th>
            </tr>
          </thead>
          <tbody>
            {byVersion.map((v) => (
              <tr key={`${v.gameId}:${v.appVersion}`}>
                <td>{v.gameName}</td>
                <th scope="row">
                  <Link href={`/admin/crashs?jeu=${v.gameId}&version=${encodeURIComponent(v.appVersion)}`}>{v.appVersion}</Link>
                </th>
                <td>{v.reports}</td>
                <td>{v.groups}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
