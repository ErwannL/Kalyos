import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { LOC_STATES, type LocState } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getFile, getProject, listEntries, stateCounts } from "@/lib/localize/service";
import ConfirmDelete from "../../../_components/ConfirmDelete";
import { deleteFileAction } from "../../actions";
import EntryForm from "../../EntryForm";
import TranslatePanel from "../../TranslatePanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fichier Localize (admin)", robots: { index: false, follow: false } };

const first = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export default async function FilePage({
  params,
  searchParams,
}: {
  params: Promise<{ fileId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { fileId } = await params;
  const sp = await searchParams;
  const db = getDb();
  const file = await getFile(db, fileId);
  if (!file) notFound();
  const project = (await getProject(db, file.projectId))!;
  const etat = first(sp.etat);
  const state = (LOC_STATES as readonly string[]).includes(etat) ? (etat as LocState) : undefined;
  const q = first(sp.q).slice(0, 200);
  const pageNo = Math.max(1, Number.parseInt(first(sp.page), 10) || 1);
  const [{ rows, total, page, pages }, counts] = await Promise.all([listEntries(db, fileId, { state, q, page: pageNo }), stateCounts(db, fileId)]);
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (state) u.set("etat", state);
    if (q) u.set("q", q);
    u.set("page", String(p));
    return `/admin/localize/fichiers/${fileId}?${u.toString()}`;
  };

  return (
    <section className="admin-card admin-wide">
      <h1>{file.name}</h1>
      <p className="admin-actions">
        <Link href={`/admin/localize/${project.id}`}>{project.name}</Link>
        <a href={`/admin/localize/fichiers/${fileId}/export`} download>
          Exporter le fichier
        </a>
      </p>
      <p>
        {file.format.toUpperCase()} · {project.sourceLang ?? "?"} → {file.targetLang} · à traduire : {counts["à-traduire"]} · traduit par l&apos;IA :{" "}
        {counts["traduit-ia"]} · relu : {counts.relu}
      </p>
      <p>
        Cochez des entrées pour ne traduire que la sélection ; sans sélection, le bouton traduit les entrées « à-traduire » du fichier. Les entrées
        « relu » ne sont jamais écrasées.
      </p>
      <TranslatePanel fileId={fileId} />

      <form method="get" className="admin-actions" aria-label="Filtrer les entrées">
        <label>
          État{" "}
          <select name="etat" defaultValue={state ?? ""}>
            <option value="">Tous</option>
            {LOC_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Recherche <input name="q" defaultValue={q} maxLength={200} />
        </label>
        <button type="submit" className="secondary">
          Filtrer
        </button>
      </form>

      <p>
        {total} entrée(s) — page {page} / {pages}
      </p>
      <ul className="loc-entries">
        {rows.map((e) => (
          <li key={e.id} className="loc-entry" data-key={e.key}>
            <div className="loc-entry-head">
              <label>
                <input type="checkbox" data-select-entry value={e.id} aria-label={`Sélectionner ${e.key}`} />
              </label>
              <code>{e.key}</code> <span className="loc-state">{e.state}</span>
            </div>
            {e.context && <p className="loc-context">{e.context}</p>}
            <p className="loc-source" lang={project.sourceLang ?? undefined}>
              {e.source}
            </p>
            <EntryForm key={`${e.state}|${e.updatedAt.getTime()}`} entry={e} />
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p>Aucune entrée.</p>}
      <nav className="admin-actions" aria-label="Pagination">
        {page > 1 && <Link href={href(page - 1)}>Page précédente</Link>}
        {page < pages && <Link href={href(page + 1)}>Page suivante</Link>}
      </nav>
      {canDelete(user.role) && <ConfirmDelete action={deleteFileAction} id={fileId} name={file.name} />}
    </section>
  );
}
