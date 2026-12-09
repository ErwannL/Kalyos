import Link from "next/link";
import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { listAudit } from "@/lib/audit";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.journal);

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19) + " UTC";

function parsePage(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1;
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("owner");
  const t = adminT(user.locale);
  const j = t.journal;
  // Libellés traduits ; les données (cible inconnue, valeurs de filtre) restent telles quelles.
  const targetLabels: Record<string, string> = j.targets;
  const filterLabels: Record<string, string> = j.filterKeys;
  const page = parsePage((await searchParams).page);
  const { items, total, pages } = await listAudit(getDb(), page);
  const href = (p: number) => (p > 1 ? `/admin/journal?page=${p}` : "/admin/journal");
  return (
    <section className="admin-card admin-wide">
      <h1>{j.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      <p>
        {j.intro}
      </p>
      <table data-testid="audit-table">
        <caption className="sr-only">{j.title}</caption>
        <thead>
          <tr>
            <th scope="col">{j.when}</th>
            <th scope="col">{j.who}</th>
            <th scope="col">{j.action}</th>
            <th scope="col">{j.target}</th>
            <th scope="col">{j.rows}</th>
            <th scope="col">{j.filters}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.id}>
              <td>{fmt(e.createdAt)}</td>
              <td>{e.userName ?? j.deletedAccount}</td>
              <td>{j.actions[e.action]}</td>
              <td>{targetLabels[e.target] ?? e.target}</td>
              <td>{e.rowCount}</td>
              <td>
                {Object.entries(e.filters)
                  .map(([k, v]) => `${filterLabels[k] ?? k} : ${v}`)
                  .join(", ") || "—"}
              </td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={6}>{j.none}</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="admin-actions">
        {page > 1 && <Link href={href(page - 1)}>{t.common.previousPage}</Link>}
        <span>
          {j.count(page, pages, total)}
        </span>
        {page < pages && <Link href={href(page + 1)}>{t.common.nextPage}</Link>}
      </p>
    </section>
  );
}
