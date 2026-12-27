import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { getDb } from "@/db/client";
import type { Game } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { folderPaths, listFolders } from "@/lib/content/folders";
import { listAllGames } from "@/lib/content/games";
import { buildTree, findFolder, MAX_PER_LEVEL, type LevelItem } from "@/lib/content/tree";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import ConfirmDelete from "../_components/ConfirmDelete";
import { deleteFolderAction, deleteGameAction, moveFolderAction, moveGameAction } from "./actions";
import FolderForm from "./FolderForm";
import PublishButton from "./PublishButton";

export const generateMetadata = adminMetadata((t) => t.meta.games);

export default async function AdminJeuxPage({ searchParams }: { searchParams: Promise<{ refus?: string }> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const g18 = t.games;
  const db = getDb();
  const [games, folders, { refus }] = await Promise.all([listAllGames(db), listFolders(db), searchParams]);
  const tree = buildTree(folders, games, { keepEmpty: true });
  // La limite porte sur ce que voit un visiteur : ni les brouillons ni les dossiers vides.
  const visible = buildTree(folders, games.filter((g) => g.published));

  const occupancy = (items: readonly LevelItem<Game>[]) => (
    <span className="admin-slots">
      <span aria-hidden="true">
        {items.map((i) => (
          <span
            key={i.kind === "game" ? i.game.id : i.id}
            className="admin-slot"
            style={i.kind === "game" ? ({ "--slot": i.game.accentColor } as CSSProperties) : undefined}
          />
        ))}
      </span>
      {g18.count(items.length, MAX_PER_LEVEL)}
    </span>
  );

  const move = (action: (fd: FormData) => Promise<void>, id: string, name: string, direction: "up" | "down", disabled: boolean) => (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="direction" value={direction} />
      <button type="submit" className="secondary" disabled={disabled} aria-label={direction === "up" ? g18.moveUp(name) : g18.moveDown(name)}>
        {direction === "up" ? "↑" : "↓"}
      </button>
    </form>
  );

  const rows = (items: readonly LevelItem<Game>[], depth: number): ReactNode[] =>
    items.flatMap((item, i) => {
      const indent = { "--depth": depth } as CSSProperties;
      const first = i === 0;
      const last = i === items.length - 1;
      if (item.kind === "folder") {
        const shown = findFolder(visible, (f) => f.id === item.id)?.at(-1)?.items ?? [];
        return [
          <tr key={item.id} className="admin-folder-row" style={indent}>
            <th scope="row">
              <span lang="fr">{item.name}</span>
            </th>
            <td colSpan={2}>
              {g18.folders.label} {occupancy(shown)}
            </td>
            <td>
              <div className="admin-actions">
                {move(moveFolderAction, item.id, item.name, "up", first)}
                {move(moveFolderAction, item.id, item.name, "down", last)}
                <Link href={`/admin/jeux/dossiers/${item.id}`} aria-label={g18.editLabel(item.name)}>
                  {t.common.edit}
                </Link>
                {canDelete(user.role) && item.items.length === 0 && (
                  <ConfirmDelete action={deleteFolderAction} id={item.id} name={item.name} lang={user.locale} />
                )}
              </div>
            </td>
          </tr>,
          ...rows(item.items, depth + 1),
        ];
      }
      const g = item.game;
      return [
        <tr key={g.id} style={indent}>
          <th scope="row">
            {g.name}
          </th>
          <td>{g18.statuses[g.status]}</td>
          <td>{g.published ? t.common.published : t.common.draft}</td>
          <td>
            <div className="admin-actions">
              {move(moveGameAction, g.id, g.name, "up", first)}
              {move(moveGameAction, g.id, g.name, "down", last)}
              <PublishButton id={g.id} name={g.name} published={g.published} lang={user.locale} />
              <Link href={`/admin/jeux/${g.id}`} aria-label={g18.editLabel(g.name)}>
                {t.common.edit}
              </Link>
              {canDelete(user.role) && <ConfirmDelete action={deleteGameAction} id={g.id} name={g.name} lang={user.locale} />}
            </div>
          </td>
        </tr>,
      ];
    });

  return (
    <section className="admin-card admin-wide">
      <h1>{g18.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
        <Link href="/admin/jeux/nouveau">{g18.create}</Link>
      </p>
      {refus === "dossier" && (
        <p role="alert" className="admin-error">
          {g18.folders.notEmpty}
        </p>
      )}
      <p>
        {g18.home} {occupancy(visible)}
      </p>
      <p className="admin-hint">{g18.countHint}</p>
      <table className="admin-games">
        <caption className="sr-only">{g18.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.common.name}</th>
            <th scope="col">{t.common.status}</th>
            <th scope="col">{g18.publication}</th>
            <th scope="col">{t.common.actions}</th>
          </tr>
        </thead>
        <tbody>{rows(tree, 0)}</tbody>
      </table>
      {games.length === 0 && <p>{g18.none}</p>}
      <h2>{g18.folders.newTitle}</h2>
      <FolderForm folders={folderPaths(folders)} games={games.map((g) => ({ id: g.id, label: g.name }))} lang={user.locale} />
    </section>
  );
}
