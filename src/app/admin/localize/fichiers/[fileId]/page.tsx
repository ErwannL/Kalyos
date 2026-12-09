import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { LOC_STATES, type LocState } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getFile, getProject, listEntries, stateCounts } from "@/lib/localize/service";
import ConfirmDelete from "../../../_components/ConfirmDelete";
import { deleteFileAction } from "../../actions";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import EntryForm from "../../EntryForm";
import TranslatePanel from "../../TranslatePanel";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.localizeFile);

const first = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export default async function FilePage({
  params,
  searchParams,
}: {
  params: Promise<{ fileId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const l18 = t.localize;
  const f18 = l18.file;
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
          {f18.export}
        </a>
      </p>
      <p>
        {f18.summary(file.format.toUpperCase(), project.sourceLang ?? "?", file.targetLang, counts["à-traduire"], counts["traduit-ia"], counts.relu)}
      </p>
      <p>
        {f18.help}
      </p>
      <TranslatePanel fileId={fileId} lang={user.locale} />

      <form method="get" className="admin-actions" aria-label={f18.filterLabel}>
        <label>
          {f18.state}{" "}
          <select name="etat" defaultValue={state ?? ""}>
            <option value="">{t.common.all}</option>
            {LOC_STATES.map((s) => (
              <option key={s} value={s}>
                {l18.states[s] ?? s}
              </option>
            ))}
          </select>
        </label>
        <label>
          {f18.search} <input name="q" defaultValue={q} maxLength={200} />
        </label>
        <button type="submit" className="secondary">
          {t.common.filter}
        </button>
      </form>

      <p>
        {f18.total(total, page, pages)}
      </p>
      <ul className="loc-entries">
        {rows.map((e) => (
          <li key={e.id} className="loc-entry" data-key={e.key}>
            <div className="loc-entry-head">
              <label>
                <input type="checkbox" data-select-entry value={e.id} aria-label={f18.select(e.key)} />
              </label>
              <code>{e.key}</code> <span className="loc-state">{l18.states[e.state] ?? e.state}</span>
            </div>
            {e.context && <p className="loc-context">{e.context}</p>}
            <p className="loc-source" lang={project.sourceLang ?? undefined}>
              {e.source}
            </p>
            <EntryForm key={`${e.state}|${e.updatedAt.getTime()}`} entry={e} lang={user.locale} />
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p>{f18.noEntries}</p>}
      <nav className="admin-actions" aria-label={t.common.pagination}>
        {page > 1 && <Link href={href(page - 1)}>{t.common.previousPage}</Link>}
        {page < pages && <Link href={href(page + 1)}>{t.common.nextPage}</Link>}
      </nav>
      {canDelete(user.role) && <ConfirmDelete action={deleteFileAction} id={fileId} name={file.name} lang={user.locale} />}
    </section>
  );
}
