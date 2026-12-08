import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { CRASH_STATUSES } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { listAllGames } from "@/lib/content/games";
import { CRASH_SORTS, crashCountsByVersion, crashStatusSchema, listCrashGroups, type CrashSort } from "@/lib/crash/queries";
import { setCrashStatusAction } from "./actions";

export const metadata: Metadata = { title: "Crashs (admin)", robots: { index: false, follow: false } };

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

type Search = { jeu?: string; version?: string; statut?: string; tri?: string };

export default async function AdminCrashsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser();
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
      <h1>Crashs</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
      </p>
      <form method="get" className="admin-form" aria-label="Filtres">
        <label htmlFor="jeu">Jeu</label>
        <select id="jeu" name="jeu" defaultValue={sp.jeu ?? ""}>
          <option value="">Tous</option>
          {games.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <label htmlFor="version">Version</label>
        <input id="version" name="version" defaultValue={sp.version ?? ""} maxLength={64} />
        <label htmlFor="statut">Statut</label>
        <select id="statut" name="statut" defaultValue={status.success ? status.data : ""}>
          <option value="">Tous</option>
          {CRASH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label htmlFor="tri">Tri</label>
        <select id="tri" name="tri" defaultValue={sort}>
          <option value="recent">Dernière occurrence</option>
          <option value="compteur">Nombre d&apos;occurrences</option>
        </select>
        <button type="submit">Filtrer</button>
      </form>

      <h2>Groupes</h2>
      {groups.length === 0 ? (
        <p>Aucun crash reçu pour ces critères.</p>
      ) : (
        <table>
          <caption className="sr-only">Groupes de crashs</caption>
          <thead>
            <tr>
              <th scope="col">Crash</th>
              <th scope="col">Jeu</th>
              <th scope="col">Occurrences</th>
              <th scope="col">Dernière</th>
              <th scope="col">Statut</th>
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
                    <select name="status" defaultValue={g.status} aria-label={`Statut de ${g.title}`}>
                      {CRASH_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="secondary">
                      Changer
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Crashs par version</h2>
      {byVersion.length === 0 ? (
        <p>Aucune donnée.</p>
      ) : (
        <table data-testid="by-version">
          <caption className="sr-only">Rapports reçus par jeu et par version</caption>
          <thead>
            <tr>
              <th scope="col">Jeu</th>
              <th scope="col">Version</th>
              <th scope="col">Rapports</th>
              <th scope="col">Groupes</th>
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
