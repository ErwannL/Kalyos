"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { saveFolderAction, type SaveFolderState } from "./actions";

type Option = { id: string; label: string };

export default function FolderForm({
  folder,
  folders,
  games = [],
  lang,
}: {
  folder?: { id: string; name: string; parentId: string | null };
  /** Dossiers qui peuvent contenir celui-ci. */
  folders: Option[];
  /** À la création : jeux qu'on peut y ranger tout de suite. */
  games?: Option[];
  lang: Lang;
}) {
  const t = adminT(lang);
  const f = t.games.folders;
  const [state, action, pending] = useActionState<SaveFolderState, FormData>(saveFolderAction, {});
  const val = (name: string, fallback: string) => state.values?.[name] ?? fallback;
  return (
    // React vide le formulaire après l'action : la clé le remonte avec la saisie refusée.
    <form key={JSON.stringify(state.values)} className="admin-form" action={action} noValidate>
      <input type="hidden" name="id" value={folder?.id ?? ""} />
      <label htmlFor="folder-name">{folder ? f.name : f.newName}</label>
      <input id="folder-name" name="name" required maxLength={60} defaultValue={val("name", folder?.name ?? "")} />
      <label htmlFor="folder-parent">{f.parent}</label>
      <select id="folder-parent" name="parentId" defaultValue={val("parentId", folder?.parentId ?? "")}>
        <option value="">{t.games.home}</option>
        {folders.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {!folder && (
        <>
          <label htmlFor="folder-game">{f.alsoMove}</label>
          <select id="folder-game" name="gameId" defaultValue={val("gameId", "")}>
            <option value="">{t.common.none}</option>
            {games.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </>
      )}
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {folder ? t.common.save : f.create}
      </button>
    </form>
  );
}
