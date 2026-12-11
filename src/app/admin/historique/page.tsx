import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { HISTORY_ACTIONS, HISTORY_RESOURCES, listHistory, listHistoryActors, type HistoryItem, type JsonValue } from "@/lib/history";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { parseHistoryParams, type HistoryRawParams } from "./filters";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.history);

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
const SHORT = 120;

/** Texte complet d'une valeur JSON : une chaîne telle quelle, le reste en JSON. */
const full = (v: JsonValue | undefined): string => (typeof v === "string" ? v : JSON.stringify(v ?? null));

function Value({ v, empty, more }: { v: JsonValue | undefined; empty: string; more: string }) {
  const text = full(v);
  if (text === "" || v === null || v === undefined) return <em>{empty}</em>;
  if (text.length <= SHORT) return <code>{text}</code>;
  return (
    <details>
      <summary>
        <code>{text.slice(0, SHORT)}…</code> <span className="sr-only">{more}</span>
      </summary>
      <pre>{text}</pre>
    </details>
  );
}

function Changes({ e, empty, more }: { e: HistoryItem; empty: string; more: string }) {
  const keys = [...new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})])];
  if (keys.length === 0) return <>—</>;
  return (
    <ul>
      {keys.map((k) => (
        <li key={k}>
          <strong>{k}</strong> :{" "}
          {e.before && (
            <>
              <Value v={e.before[k]} empty={empty} more={more} />
              {e.after && " → "}
            </>
          )}
          {e.after && <Value v={e.after[k]} empty={empty} more={more} />}
        </li>
      ))}
    </ul>
  );
}

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const h = t.history;
  const { filters, page, raw } = parseHistoryParams(await searchParams);
  const db = getDb();
  const [{ items, total, pages }, actors] = await Promise.all([listHistory(db, filters, page), listHistoryActors(db)]);
  const resourceLabels: Record<string, string> = h.resources;
  const actionLabels: Record<string, string> = h.actions;
  const via: Record<string, string> = { agent: h.viaAgent, webhook: h.viaWebhook, script: h.viaScript };

  const href = (p: number) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(raw satisfies HistoryRawParams)) if (v) qs.set(k, v);
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `/admin/historique?${s}` : "/admin/historique";
  };

  return (
    <section className="admin-card admin-wide">
      <h1>{h.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      <p>{h.intro}</p>
      <form method="get" action="/admin/historique" id="history-filters" data-testid="history-filters" className="admin-actions" aria-label={h.filtersLabel}>
        <label>
          {h.author}{" "}
          <select name="auteur" defaultValue={raw.auteur}>
            <option value="">{h.allAuthors}</option>
            {actors
              .filter((a) => a.id !== null)
              .map((a) => (
                <option key={a.id} value={a.id!}>
                  {a.name}
                </option>
              ))}
            <option value="system">{h.system}</option>
          </select>
        </label>
        <label>
          {h.resource}{" "}
          <select name="ressource" defaultValue={raw.ressource}>
            <option value="">{h.allResources}</option>
            {HISTORY_RESOURCES.map((r) => (
              <option key={r} value={r}>
                {resourceLabels[r]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {h.search} <input type="search" name="q" defaultValue={raw.q} maxLength={100} />
        </label>
        <label>
          {h.action}{" "}
          <select name="action" defaultValue={raw.action}>
            <option value="">{h.allActions}</option>
            {HISTORY_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {actionLabels[a]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {h.from} <input type="date" name="du" defaultValue={raw.du} />
        </label>
        <label>
          {h.to} <input type="date" name="au" defaultValue={raw.au} />
        </label>
        <button type="submit">{h.submit}</button>
        <Link href="/admin/historique">{h.reset}</Link>
      </form>
      <table data-testid="history-table">
        <caption className="sr-only">{h.title}</caption>
        <thead>
          <tr>
            <th scope="col">{h.when}</th>
            <th scope="col">{h.who}</th>
            <th scope="col">{h.what}</th>
            <th scope="col">{h.target}</th>
            <th scope="col">{h.changes}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.id}>
              <td>{fmt(e.createdAt)}</td>
              <td>
                {e.actorName}
                {e.via !== "admin" && <> ({via[e.via] ?? e.via})</>}
              </td>
              <td>{actionLabels[e.action] ?? e.action}</td>
              <td>
                {resourceLabels[e.resourceType] ?? e.resourceType} : {e.resourceLabel}
              </td>
              <td>
                <Changes e={e} empty={h.empty} more={h.showFull} />
              </td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={5}>{h.none}</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="admin-actions">
        {page > 1 && <Link href={href(page - 1)}>{t.common.previousPage}</Link>}
        <span>{h.count(page, pages, total)}</span>
        {page < pages && <Link href={href(page + 1)}>{t.common.nextPage}</Link>}
      </p>
    </section>
  );
}
