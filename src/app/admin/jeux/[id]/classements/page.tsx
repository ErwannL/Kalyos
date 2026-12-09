import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getGameById } from "@/lib/content/games";
import { listGameLeaderboards } from "@/lib/platform/admin";
import ConfirmDelete from "../../../_components/ConfirmDelete";
import { deleteLeaderboardAction } from "../../actions-donnees";
import { LeaderboardForm } from "../DataForms";

export const metadata: Metadata = { title: "Classements (admin)", robots: { index: false, follow: false } };

export default async function AdminLeaderboardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; enregistre?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { edit, enregistre } = await searchParams;
  const db = getDb();
  const game = await getGameById(db, id);
  if (!game) notFound();
  const items = await listGameLeaderboards(db, game.id);
  const editing = items.find((l) => l.id === edit);
  return (
    <section className="admin-card admin-wide">
      <h1>Classements de {game.name}</h1>
      <p className="admin-actions">
        <Link href={`/admin/jeux/${game.id}`}>Retour au jeu</Link>
        <Link href={`/admin/jeux/${game.id}/succes`}>Succès</Link>
      </p>
      {enregistre && <p role="status">Classement enregistré.</p>}
      {items.length === 0 ? (
        <p>Aucun classement pour ce jeu.</p>
      ) : (
        <table>
          <caption className="sr-only">Classements du jeu</caption>
          <thead>
            <tr>
              <th scope="col">Clé</th>
              <th scope="col">Nom</th>
              <th scope="col">Ordre</th>
              <th scope="col">Bornes du score</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((l) => (
              <tr key={l.id}>
                <th scope="row">
                  <code>{l.key}</code>
                </th>
                <td>{l.name}</td>
                <td>{l.order === "desc" ? "Décroissant" : "Croissant"}</td>
                <td>
                  {l.minScore} à {l.maxScore}
                </td>
                <td>
                  <div className="admin-actions">
                    <Link href={`/admin/jeux/${game.id}/classements?edit=${l.id}`} aria-label={`Éditer ${l.name}`}>
                      Éditer
                    </Link>
                    {canDelete(user.role) && (
                      <ConfirmDelete action={deleteLeaderboardAction} id={l.id} name={l.name} fields={{ gameId: game.id }} />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <LeaderboardForm key={editing?.id ?? "new"} gameId={game.id} leaderboard={editing} />
    </section>
  );
}
