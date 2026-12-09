import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CRASH_STATUSES } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { crashCountsByVersion, getCrashGroup, recentCrashReports } from "@/lib/crash/queries";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { deleteCrashGroupAction, setCrashStatusAction } from "../actions";

export const generateMetadata = adminMetadata((t) => t.meta.crash);

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function AdminCrashDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const c18 = t.crashes;
  const { id } = await params;
  const db = getDb();
  const group = await getCrashGroup(db, id);
  if (!group) notFound();
  const [versions, reports] = await Promise.all([crashCountsByVersion(db, { groupId: id }), recentCrashReports(db, id)]);
  return (
    <section className="admin-card admin-wide">
      <h1>{group.title}</h1>
      <p className="admin-actions">
        <Link href="/admin/crashs">{c18.back}</Link>
      </p>
      <dl className="admin-stats">
        <div>
          <dt>{t.common.game}</dt>
          <dd>{group.gameName}</dd>
        </div>
        <div>
          <dt>{c18.occurrences}</dt>
          <dd>{group.count}</dd>
        </div>
        <div>
          <dt>{c18.first}</dt>
          <dd>{fmt(group.firstSeenAt)}</dd>
        </div>
        <div>
          <dt>{c18.last}</dt>
          <dd>{fmt(group.lastSeenAt)}</dd>
        </div>
      </dl>
      <form action={setCrashStatusAction} className="admin-actions">
        <input type="hidden" name="id" value={group.id} />
        <label htmlFor="status">{t.common.status}</label>
        <select id="status" name="status" defaultValue={group.status}>
          {CRASH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {c18.statuses[s] ?? s}
            </option>
          ))}
        </select>
        <button type="submit">{c18.saveStatus}</button>
      </form>

      {user.role === "owner" && (
        <form action={deleteCrashGroupAction} className="admin-actions">
          <input type="hidden" name="id" value={group.id} />
          <button type="submit">{c18.deleteGroup}</button>
        </form>
      )}

      <h2>{c18.stack}</h2>
      {/* Texte du client : rendu comme texte par React (échappé), jamais comme HTML. */}
      <pre data-testid="call-stack">{group.callStack || c18.stackUnavailable}</pre>

      <h2>{c18.versionsHit}</h2>
      <table>
        <caption className="sr-only">{c18.versionsCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.common.version}</th>
            <th scope="col">{c18.reports}</th>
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

      <h2>{c18.lastReports}</h2>
      <table>
        <caption className="sr-only">{c18.lastReportsCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{c18.received}</th>
            <th scope="col">{t.common.version}</th>
            <th scope="col">{c18.platform}</th>
            <th scope="col">{c18.engine}</th>
            <th scope="col">{c18.message}</th>
            <th scope="col">{c18.archive}</th>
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
                    {c18.download(Math.ceil(r.archiveSize / 1024))}
                  </a>
                ) : (
                  <span>{r.archiveFailed ? c18.archiveFailed : c18.noArchive}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
