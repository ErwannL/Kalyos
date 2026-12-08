import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { STATUT_LABELS } from "@/content/labels";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { listAllGames } from "@/lib/content/games";
import ConfirmDelete from "../_components/ConfirmDelete";
import { deleteGameAction, moveGameAction, togglePublishedAction } from "./actions";

export const metadata: Metadata = { title: "Jeux (admin)", robots: { index: false, follow: false } };

export default async function AdminJeuxPage() {
  const user = await requireUser();
  const games = await listAllGames(getDb());
  return (
    <section className="admin-card admin-wide">
      <h1>Jeux</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
        <Link href="/admin/jeux/nouveau">Créer un jeu</Link>
      </p>
      <table>
        <caption className="sr-only">Jeux du studio, dans l&apos;ordre d&apos;affichage</caption>
        <thead>
          <tr>
            <th scope="col">Nom</th>
            <th scope="col">Statut</th>
            <th scope="col">Publication</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g, i) => (
            <tr key={g.id}>
              <th scope="row">{g.name}</th>
              <td>{STATUT_LABELS[g.status]}</td>
              <td>{g.published ? "Publié" : "Brouillon"}</td>
              <td>
                <div className="admin-actions">
                  <form action={moveGameAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="direction" value="up" />
                    <button type="submit" className="secondary" disabled={i === 0} aria-label={`Monter ${g.name}`}>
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
                      aria-label={`Descendre ${g.name}`}
                    >
                      ↓
                    </button>
                  </form>
                  <form action={togglePublishedAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="published" value={String(!g.published)} />
                    <button type="submit" className="secondary" aria-label={`${g.published ? "Dépublier" : "Publier"} ${g.name}`}>
                      {g.published ? "Dépublier" : "Publier"}
                    </button>
                  </form>
                  <Link href={`/admin/jeux/${g.id}`} aria-label={`Éditer ${g.name}`}>
                    Éditer
                  </Link>
                  {canDelete(user.role) && <ConfirmDelete action={deleteGameAction} id={g.id} name={g.name} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {games.length === 0 && <p>Aucun jeu. Lancez `npm run db:seed` ou créez-en un.</p>}
    </section>
  );
}
