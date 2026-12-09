import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getGameById } from "@/lib/content/games";
import { listGameLeaderboards } from "@/lib/platform/admin";
import ConfirmDelete from "../../../_components/ConfirmDelete";
import { deleteLeaderboardAction } from "../../actions-donnees";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { LeaderboardForm } from "../DataForms";

export const generateMetadata = adminMetadata((t) => t.meta.leaderboards);

export default async function AdminLeaderboardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; enregistre?: string }>;
}) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const l18 = t.leaderboards;
  const { id } = await params;
  const { edit, enregistre } = await searchParams;
  const db = getDb();
  const game = await getGameById(db, id);
  if (!game) notFound();
  const items = await listGameLeaderboards(db, game.id);
  const editing = items.find((l) => l.id === edit);
  return (
    <section className="admin-card admin-wide">
      <h1>{l18.title(game.name)}</h1>
      <p className="admin-actions">
        <Link href={`/admin/jeux/${game.id}`}>{t.achievements.backToGame}</Link>
        <Link href={`/admin/jeux/${game.id}/succes`}>{t.games.achievements}</Link>
      </p>
      {enregistre && <p role="status">{l18.saved}</p>}
      {items.length === 0 ? (
        <p>{l18.none}</p>
      ) : (
        <table>
          <caption className="sr-only">{l18.caption}</caption>
          <thead>
            <tr>
              <th scope="col">{t.achievements.key}</th>
              <th scope="col">{t.common.name}</th>
              <th scope="col">{l18.order}</th>
              <th scope="col">{l18.bounds}</th>
              <th scope="col">{t.common.actions}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((l) => (
              <tr key={l.id}>
                <th scope="row">
                  <code>{l.key}</code>
                </th>
                <td>{l.name}</td>
                <td>{l.order === "desc" ? l18.desc : l18.asc}</td>
                <td>
                  {l18.range(l.minScore, l.maxScore)}
                </td>
                <td>
                  <div className="admin-actions">
                    <Link href={`/admin/jeux/${game.id}/classements?edit=${l.id}`} aria-label={t.games.editLabel(l.name)}>
                      {t.common.edit}
                    </Link>
                    {canDelete(user.role) && (
                      <ConfirmDelete action={deleteLeaderboardAction} id={l.id} name={l.name} lang={user.locale} fields={{ gameId: game.id }} />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <LeaderboardForm key={editing?.id ?? "new"} gameId={game.id} leaderboard={editing} lang={user.locale} />
    </section>
  );
}
