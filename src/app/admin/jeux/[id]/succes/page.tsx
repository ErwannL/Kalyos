import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getGameById } from "@/lib/content/games";
import { listGameAchievements } from "@/lib/platform/admin";
import ConfirmDelete from "../../../_components/ConfirmDelete";
import { deleteAchievementAction } from "../../actions-donnees";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { AchievementForm } from "../DataForms";

export const generateMetadata = adminMetadata((t) => t.meta.achievements);

export default async function AdminAchievementsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; enregistre?: string }>;
}) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const a18 = t.achievements;
  const { id } = await params;
  const { edit, enregistre } = await searchParams;
  const db = getDb();
  const game = await getGameById(db, id);
  if (!game) notFound();
  const items = await listGameAchievements(db, game.id);
  const editing = items.find((a) => a.id === edit);
  return (
    <section className="admin-card admin-wide">
      <h1>{a18.title(game.name)}</h1>
      <p className="admin-actions">
        <Link href={`/admin/jeux/${game.id}`}>{a18.backToGame}</Link>
        <Link href={`/admin/jeux/${game.id}/classements`}>{t.games.leaderboards}</Link>
      </p>
      {enregistre && <p role="status">{a18.saved}</p>}
      {items.length === 0 ? (
        <p>{a18.none}</p>
      ) : (
        <table>
          <caption className="sr-only">{a18.caption}</caption>
          <thead>
            <tr>
              <th scope="col">{a18.key}</th>
              <th scope="col">{t.common.name}</th>
              <th scope="col">{a18.hidden}</th>
              <th scope="col">{t.common.actions}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id}>
                <th scope="row">
                  <code>{a.key}</code>
                </th>
                <td>{a.name}</td>
                <td>{a.hidden ? t.common.yes : t.common.no}</td>
                <td>
                  <div className="admin-actions">
                    <Link href={`/admin/jeux/${game.id}/succes?edit=${a.id}`} aria-label={t.games.editLabel(a.name)}>
                      {t.common.edit}
                    </Link>
                    {canDelete(user.role) && (
                      <ConfirmDelete action={deleteAchievementAction} id={a.id} name={a.name} lang={user.locale} fields={{ gameId: game.id }} />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <AchievementForm key={editing?.id ?? "new"} gameId={game.id} achievement={editing} lang={user.locale} />
    </section>
  );
}
