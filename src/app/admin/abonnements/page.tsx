import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { games } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { recordSubscriptionsView } from "@/lib/audit";
import { maskEmail } from "@/lib/ascendrya/mask";
import { isMailerConfigured } from "@/lib/subscriptions/mailer";
import { listSubscriptions, subscriptionCounts } from "@/lib/subscriptions/queries";
import ConfirmDelete from "../_components/ConfirmDelete";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { deleteSubscriptionAction } from "./actions";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.subscriptions);

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const s18 = t.subscriptions;
  // Libellé de liste : les jeux gardent leur nom (donnée) ; la newsletter du studio est un libellé d'interface.
  const listLabel = (c: { gameId: string | null; label: string }) => (c.gameId === null ? s18.newsletterList : c.label);
  const isOwner = user.role === "owner";
  const sp = await searchParams;
  const db = getDb();
  const gameList = await db.select({ id: games.id, slug: games.slug, name: games.name }).from(games).orderBy(asc(games.sortOrder), asc(games.name));
  const jeu = first(sp.jeu);
  const filter = jeu === "newsletter" ? "newsletter" : gameList.find((g) => g.slug === jeu)?.id;
  const pageNum = Number(first(sp.page));
  const page = Number.isInteger(pageNum) && pageNum >= 1 && pageNum <= 100000 ? pageNum : 1;
  const [counts, list] = await Promise.all([subscriptionCounts(db), listSubscriptions(db, { page, gameId: filter })]);
  // Adresses en clair (owner) : la consultation est journalisée avant l'affichage, comme l'export CSV. Écriture impossible : pas d'adresses.
  let clear = isOwner;
  if (isOwner) {
    try {
      await recordSubscriptionsView(db, user, { rowCount: list.items.length, page, jeu: filter === "newsletter" ? "newsletter" : gameList.find((g) => g.id === filter)?.slug });
    } catch {
      console.error("Journal : écriture impossible");
      clear = false;
    }
  }
  const href = (p: number) => {
    const q = new URLSearchParams();
    if (jeu) q.set("jeu", jeu);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/admin/abonnements?${s}` : "/admin/abonnements";
  };

  return (
    <section className="admin-card admin-wide">
      <h1>{s18.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
        {/* Téléchargement (route handler), pas une navigation de page. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        {isOwner ? <a href="/admin/abonnements/export">{s18.export}</a> : null}
      </p>
      {!isMailerConfigured() && (
        <p role="alert" className="admin-error" data-testid="mailer-warning">
          {s18.mailerWarning}
        </p>
      )}
      <table data-testid="sub-counts">
        <caption className="sr-only">{s18.countsCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{s18.list}</th>
            <th scope="col">{s18.confirmed}</th>
            <th scope="col">{s18.pending}</th>
          </tr>
        </thead>
        <tbody>
          {counts.map((c) => (
            <tr key={c.gameId ?? "newsletter"}>
              <th scope="row">{listLabel(c)}</th>
              <td>{c.confirmed}</td>
              <td>{c.pending}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <form method="get" action="/admin/abonnements" className="admin-actions">
        <label>
          {s18.listFilter}{" "}
          <select name="jeu" defaultValue={jeu ?? ""}>
            <option value="">{t.common.allFeminine}</option>
            <option value="newsletter">{s18.newsletterList}</option>
            {gameList.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">{t.common.filter}</button>
      </form>

      <p>
        {s18.count(list.total)}{!clear ? (isOwner ? s18.maskedAudit : s18.masked) : ""}.
      </p>
      <table data-testid="sub-list">
        <thead>
          <tr>
            <th scope="col">{t.common.email}</th>
            <th scope="col">{s18.list}</th>
            <th scope="col">{t.common.status}</th>
            <th scope="col">{s18.subscribedOn}</th>
            <th scope="col">{s18.emailLang}</th>
            {isOwner ? <th scope="col">{t.common.action}</th> : null}
          </tr>
        </thead>
        <tbody>
          {list.items.map((s) => (
            <tr key={s.id}>
              <td>{clear ? s.email : maskEmail(s.email)}</td>
              <td>{listLabel(s)}</td>
              <td>{s.confirmedAt ? s18.statusConfirmed : s18.statusPending}</td>
              <td>{fmt(s.createdAt)}</td>
              <td>{t.locale.names[s.locale]}</td>
              {isOwner ? (
                <td>
                  <ConfirmDelete action={deleteSubscriptionAction} id={s.id} name={maskEmail(s.email)} lang={user.locale} />
                </td>
              ) : null}
            </tr>
          ))}
          {list.items.length === 0 && (
            <tr>
              <td colSpan={isOwner ? 6 : 5}>{s18.none}</td>
            </tr>
          )}
        </tbody>
      </table>
      {list.pages > 1 && (
        <nav aria-label={t.common.pagination} className="admin-actions">
          {page > 1 && <Link href={href(page - 1)}>{t.common.previous}</Link>}
          <span>
            {t.common.pageOf(Math.min(page, list.pages), list.pages)}
          </span>
          {page < list.pages && <Link href={href(page + 1)}>{t.common.next}</Link>}
        </nav>
      )}
    </section>
  );
}
