import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getGameById } from "@/lib/content/games";
import { listGameAchievements } from "@/lib/platform/admin";
import ConfirmDelete from "../../../_components/ConfirmDelete";
import { deleteAchievementAction } from "../../actions-donnees";
import { AchievementForm } from "../DataForms";

export const metadata: Metadata = { title: "Succès (admin)", robots: { index: false, follow: false } };

export default async function AdminAchievementsPage({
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
  const items = await listGameAchievements(db, game.id);
  const editing = items.find((a) => a.id === edit);
  return (
    <section className="admin-card admin-wide">
      <h1>Succès de {game.name}</h1>
      <p className="admin-actions">
        <Link href={`/admin/jeux/${game.id}`}>Retour au jeu</Link>
        <Link href={`/admin/jeux/${game.id}/classements`}>Classements</Link>
      </p>
      {enregistre && <p role="status">Succès enregistré.</p>}
      {items.length === 0 ? (
        <p>Aucun succès pour ce jeu.</p>
      ) : (
        <table>
          <caption className="sr-only">Succès du jeu</caption>
          <thead>
            <tr>
              <th scope="col">Clé</th>
              <th scope="col">Nom</th>
              <th scope="col">Caché</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id}>
                <th scope="row">
                  <code>{a.key}</code>
                </th>
                <td>{a.name}</td>
                <td>{a.hidden ? "Oui" : "Non"}</td>
                <td>
                  <div className="admin-actions">
                    <Link href={`/admin/jeux/${game.id}/succes?edit=${a.id}`} aria-label={`Éditer ${a.name}`}>
                      Éditer
                    </Link>
                    {canDelete(user.role) && (
                      <ConfirmDelete action={deleteAchievementAction} id={a.id} name={a.name} fields={{ gameId: game.id }} />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <AchievementForm key={editing?.id ?? "new"} gameId={game.id} achievement={editing} />
    </section>
  );
}
