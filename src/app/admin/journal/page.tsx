import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { listAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Journal des consultations", robots: { index: false, follow: false } };

const ACTION_LABELS = { view_clear: "Affichage en clair", export_csv: "Export CSV", delete_crash_group: "Suppression d'un groupe de crashs" } as const;
const TARGET_LABELS: Record<string, string> = {
  ascendrya_preregistrations: "Préinscriptions Ascendrya",
  subscriptions_csv: "Abonnés confirmés",
  subscriptions_list: "Liste des abonnés",
};
const FILTER_LABELS: Record<string, string> = { page: "page", lang: "langue", jeu: "jeu" };
const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19) + " UTC";

function parsePage(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1;
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole("owner");
  const page = parsePage((await searchParams).page);
  const { items, total, pages } = await listAudit(getDb(), page);
  const href = (p: number) => (p > 1 ? `/admin/journal?page=${p}` : "/admin/journal");
  return (
    <section className="admin-card admin-wide">
      <h1>Journal des consultations</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
      </p>
      <p>
        Consultations de données personnelles par l&apos;équipe (affichage en clair, exports). Le journal ne contient aucune adresse
        e-mail et les entrées sont supprimées au bout d&apos;un an.
      </p>
      <table data-testid="audit-table">
        <caption className="sr-only">Journal des consultations</caption>
        <thead>
          <tr>
            <th scope="col">Quand</th>
            <th scope="col">Qui</th>
            <th scope="col">Action</th>
            <th scope="col">Cible</th>
            <th scope="col">Lignes</th>
            <th scope="col">Filtres</th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.id}>
              <td>{fmt(e.createdAt)}</td>
              <td>{e.userName ?? "Compte supprimé"}</td>
              <td>{ACTION_LABELS[e.action]}</td>
              <td>{TARGET_LABELS[e.target] ?? e.target}</td>
              <td>{e.rowCount}</td>
              <td>
                {Object.entries(e.filters)
                  .map(([k, v]) => `${FILTER_LABELS[k] ?? k} : ${v}`)
                  .join(", ") || "—"}
              </td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={6}>Aucune entrée.</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="admin-actions">
        {page > 1 && <Link href={href(page - 1)}>Page précédente</Link>}
        <span>
          Page {page} / {pages} ({total} entrée{total > 1 ? "s" : ""})
        </span>
        {page < pages && <Link href={href(page + 1)}>Page suivante</Link>}
      </p>
    </section>
  );
}
