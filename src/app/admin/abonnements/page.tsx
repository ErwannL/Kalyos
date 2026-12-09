import type { Metadata } from "next";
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
import { deleteSubscriptionAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Abonnements (admin)", robots: { index: false, follow: false } };

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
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
      <h1>Abonnements</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
        {/* Téléchargement (route handler), pas une navigation de page. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        {isOwner ? <a href="/admin/abonnements/export">Exporter les confirmés (CSV)</a> : null}
      </p>
      {!isMailerConfigured() && (
        <p role="alert" className="admin-error" data-testid="mailer-warning">
          Aucun envoi d&apos;e-mail n&apos;est configuré (SMTP_URL et MAIL_FROM) : les inscriptions sont enregistrées, mais les e-mails de
          confirmation ne partent pas : elles resteront en attente et seront supprimées après 7 jours (cron quotidien de purge, ou à la prochaine inscription).
        </p>
      )}
      <table data-testid="sub-counts">
        <caption className="sr-only">Abonnements par liste</caption>
        <thead>
          <tr>
            <th scope="col">Liste</th>
            <th scope="col">Confirmés</th>
            <th scope="col">En attente</th>
          </tr>
        </thead>
        <tbody>
          {counts.map((c) => (
            <tr key={c.gameId ?? "newsletter"}>
              <th scope="row">{c.label}</th>
              <td>{c.confirmed}</td>
              <td>{c.pending}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <form method="get" action="/admin/abonnements" className="admin-actions">
        <label>
          Liste{" "}
          <select name="jeu" defaultValue={jeu ?? ""}>
            <option value="">Toutes</option>
            <option value="newsletter">Newsletter du studio</option>
            {gameList.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Filtrer</button>
      </form>

      <p>
        {list.total} inscription(s){!clear ? (isOwner ? " — adresses masquées : journal indisponible" : " — adresses masquées pour le rôle éditeur") : ""}.
      </p>
      <table data-testid="sub-list">
        <thead>
          <tr>
            <th scope="col">E-mail</th>
            <th scope="col">Liste</th>
            <th scope="col">Statut</th>
            <th scope="col">Inscrit le</th>
            {isOwner ? <th scope="col">Action</th> : null}
          </tr>
        </thead>
        <tbody>
          {list.items.map((s) => (
            <tr key={s.id}>
              <td>{clear ? s.email : maskEmail(s.email)}</td>
              <td>{s.label}</td>
              <td>{s.confirmedAt ? "Confirmé" : "En attente"}</td>
              <td>{fmt(s.createdAt)}</td>
              {isOwner ? (
                <td>
                  <ConfirmDelete action={deleteSubscriptionAction} id={s.id} name={maskEmail(s.email)} />
                </td>
              ) : null}
            </tr>
          ))}
          {list.items.length === 0 && (
            <tr>
              <td colSpan={isOwner ? 5 : 4}>Aucune inscription.</td>
            </tr>
          )}
        </tbody>
      </table>
      {list.pages > 1 && (
        <nav aria-label="Pagination" className="admin-actions">
          {page > 1 && <Link href={href(page - 1)}>Précédent</Link>}
          <span>
            Page {Math.min(page, list.pages)} / {list.pages}
          </span>
          {page < list.pages && <Link href={href(page + 1)}>Suivant</Link>}
        </nav>
      )}
    </section>
  );
}
