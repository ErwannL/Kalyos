"use client";

import { useActionState } from "react";
import type { Game, Media } from "@/db/schema";
import { saveGameAction, type SaveGameState } from "./actions";

export default function GameForm({ game, medias }: { game?: Game; medias: Media[] }) {
  const [state, action, pending] = useActionState<SaveGameState, FormData>(saveGameAction, {});
  const v = state.values;
  const val = (name: string, fallback: string) => v?.[name] ?? fallback;
  const checked = (name: string, fallback: boolean) => (v ? v[name] === "on" : fallback);
  return (
    <form className="admin-form" action={action} noValidate>
      <input type="hidden" name="id" value={game?.id ?? ""} />
      <label htmlFor="name">Nom</label>
      <input id="name" name="name" required maxLength={100} defaultValue={val("name", game?.name ?? "")} />
      <label htmlFor="slug">Slug (minuscules, chiffres, tirets)</label>
      <input id="slug" name="slug" required maxLength={64} pattern="[a-z0-9-]+" defaultValue={val("slug", game?.slug ?? "")} />
      <label htmlFor="pitch">Accroche</label>
      <input id="pitch" name="pitch" required maxLength={300} defaultValue={val("pitch", game?.pitch ?? "")} />
      <label htmlFor="description">Description (Markdown, HTML brut non interprété)</label>
      <textarea id="description" name="description" defaultValue={val("description", game?.description ?? "")} />
      <label htmlFor="status">Statut</label>
      <select id="status" name="status" defaultValue={val("status", game?.status ?? "en-projet")}>
        <option value="en-cours">En cours</option>
        <option value="en-projet">En projet</option>
      </select>
      <label htmlFor="genre">Genre</label>
      <input id="genre" name="genre" required maxLength={60} defaultValue={val("genre", game?.genre ?? "")} />
      <label htmlFor="accentColor">Couleur d&apos;accent</label>
      <input id="accentColor" name="accentColor" type="color" defaultValue={val("accentColor", game?.accentColor ?? "#8ab4ff")} />
      <label htmlFor="externalUrl">Lien externe (https, facultatif)</label>
      <input id="externalUrl" name="externalUrl" type="url" defaultValue={val("externalUrl", game?.externalUrl ?? "")} />
      <label htmlFor="githubRepo">Repo GitHub (owner/nom, facultatif)</label>
      <input
        id="githubRepo"
        name="githubRepo"
        maxLength={140}
        placeholder="ErwannL/idleproject"
        pattern="[A-Za-z0-9_.\-]+/[A-Za-z0-9_.\-]+"
        defaultValue={val("githubRepo", game?.githubRepo ?? "")}
      />
      <label htmlFor="coverMediaId">Image de couverture</label>
      <select id="coverMediaId" name="coverMediaId" defaultValue={val("coverMediaId", game?.coverMediaId ?? "")}>
        <option value="">Aucune</option>
        {medias.map((m) => (
          <option key={m.id} value={m.id}>
            {m.filename} ({m.alt})
          </option>
        ))}
      </select>
      <label className="admin-check" htmlFor="placeholder">
        <input id="placeholder" name="placeholder" type="checkbox" defaultChecked={checked("placeholder", game?.placeholder ?? false)} />
        Jeu provisoire (affiche « Bientôt dévoilé »)
      </label>
      <label className="admin-check" htmlFor="published">
        <input id="published" name="published" type="checkbox" defaultChecked={checked("published", game?.published ?? false)} />
        Publié
      </label>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {game ? "Enregistrer" : "Créer le jeu"}
      </button>
    </form>
  );
}
