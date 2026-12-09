import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CRASH_STATUSES } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { crashCountsByVersion, getCrashGroup, recentCrashReports } from "@/lib/crash/queries";
import { deleteCrashGroupAction, setCrashStatusAction } from "../actions";

export const metadata: Metadata = { title: "Crash (admin)", robots: { index: false, follow: false } };

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function AdminCrashDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const db = getDb();
  const group = await getCrashGroup(db, id);
  if (!group) notFound();
  const [versions, reports] = await Promise.all([crashCountsByVersion(db, { groupId: id }), recentCrashReports(db, id)]);
  return (
    <section className="admin-card admin-wide">
      <h1>{group.title}</h1>
      <p className="admin-actions">
        <Link href="/admin/crashs">Retour aux crashs</Link>
      </p>
      <dl className="admin-stats">
        <div>
          <dt>Jeu</dt>
          <dd>{group.gameName}</dd>
        </div>
        <div>
          <dt>Occurrences</dt>
          <dd>{group.count}</dd>
        </div>
        <div>
          <dt>Première</dt>
          <dd>{fmt(group.firstSeenAt)}</dd>
        </div>
        <div>
          <dt>Dernière</dt>
          <dd>{fmt(group.lastSeenAt)}</dd>
        </div>
      </dl>
      <form action={setCrashStatusAction} className="admin-actions">
        <input type="hidden" name="id" value={group.id} />
        <label htmlFor="status">Statut</label>
        <select id="status" name="status" defaultValue={group.status}>
          {CRASH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button type="submit">Enregistrer le statut</button>
      </form>

      {user.role === "owner" && (
        <form action={deleteCrashGroupAction} className="admin-actions">
          <input type="hidden" name="id" value={group.id} />
          <button type="submit">Supprimer ce groupe et ses rapports</button>
        </form>
      )}

      <h2>Pile</h2>
      {/* Texte du client : rendu comme texte par React (échappé), jamais comme HTML. */}
      <pre data-testid="call-stack">{group.callStack || "Pile indisponible."}</pre>

      <h2>Versions touchées</h2>
      <table>
        <caption className="sr-only">Rapports du groupe par version</caption>
        <thead>
          <tr>
            <th scope="col">Version</th>
            <th scope="col">Rapports</th>
          </tr>
        </thead>
        <tbody>
          {versions.map((v) => (
            <tr key={v.appVersion}>
              <th scope="row">{v.appVersion}</th>
              <td>{v.reports}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Derniers rapports</h2>
      <table>
        <caption className="sr-only">Derniers rapports du groupe</caption>
        <thead>
          <tr>
            <th scope="col">Reçu</th>
            <th scope="col">Version</th>
            <th scope="col">Plateforme</th>
            <th scope="col">Moteur</th>
            <th scope="col">Message</th>
            <th scope="col">Archive</th>
          </tr>
        </thead>
        <tbody>
          {reports.map((r) => (
            <tr key={r.id}>
              <th scope="row">{fmt(r.receivedAt)}</th>
              <td>{r.appVersion}</td>
              <td>{r.platform}</td>
              <td>{r.engineVersion}</td>
              <td>{r.errorMessage.slice(0, 160)}</td>
              <td>
                {/* Route handler (pas de <Link>) : téléchargement d'un fichier, pas une navigation. */}
                {r.storageKey ? (
                  <a href={`/admin/crashs/rapport/${r.id}`} download>
                    Télécharger ({Math.ceil(r.archiveSize / 1024)} Ko)
                  </a>
                ) : (
                  <span>archive non conservée (store privé non configuré)</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
