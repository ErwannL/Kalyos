import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { listAllGames } from "@/lib/content/games";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import ConfirmDelete from "../_components/ConfirmDelete";
import { deleteGameAction, moveGameAction, togglePublishedAction } from "./actions";

export const generateMetadata = adminMetadata((t) => t.meta.games);

export default async function AdminJeuxPage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const g18 = t.games;
  const games = await listAllGames(getDb());
  return (
    <section className="admin-card admin-wide">
      <h1>{g18.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
        <Link href="/admin/jeux/nouveau">{g18.create}</Link>
      </p>
      <table>
        <caption className="sr-only">{g18.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.common.name}</th>
            <th scope="col">{t.common.status}</th>
            <th scope="col">{g18.publication}</th>
            <th scope="col">{t.common.actions}</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g, i) => (
            <tr key={g.id}>
              <th scope="row">{g.name}</th>
              <td>{g18.statuses[g.status]}</td>
              <td>{g.published ? t.common.published : t.common.draft}</td>
              <td>
                <div className="admin-actions">
                  <form action={moveGameAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="direction" value="up" />
                    <button type="submit" className="secondary" disabled={i === 0} aria-label={g18.moveUp(g.name)}>
                      ↑
                    </button>
                  </form>
                  <form action={moveGameAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="direction" value="down" />
                    <button
                      type="submit"
                      className="secondary"
                      disabled={i === games.length - 1}
                      aria-label={g18.moveDown(g.name)}
                    >
                      ↓
                    </button>
                  </form>
                  <form action={togglePublishedAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="published" value={String(!g.published)} />
                    <button type="submit" className="secondary" aria-label={g.published ? g18.unpublishLabel(g.name) : g18.publishLabel(g.name)}>
                      {g.published ? g18.unpublish : g18.publish}
                    </button>
                  </form>
                  <Link href={`/admin/jeux/${g.id}`} aria-label={g18.editLabel(g.name)}>
                    {t.common.edit}
                  </Link>
                  {canDelete(user.role) && <ConfirmDelete action={deleteGameAction} id={g.id} name={g.name} lang={user.locale} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {games.length === 0 && <p>{g18.none}</p>}
    </section>
  );
}
