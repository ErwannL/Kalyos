"use client";

import { useActionState } from "react";
import { savePressAction, type SavePressState } from "./actions";

export interface PressFormProps {
  studioText: string;
  contact: string;
  media: { id: string; filename: string; alt: string; url: string; selected: boolean }[];
  games: { id: string; name: string; published: boolean; selected: boolean }[];
}

export default function PressForm({ studioText, contact, media, games }: PressFormProps) {
  const [state, action, pending] = useActionState<SavePressState, FormData>(savePressAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <label htmlFor="studioText">Présentation du studio (Markdown ; vide = premier paragraphe de la page « studio »)</label>
      <textarea id="studioText" name="studioText" rows={8} maxLength={10000} defaultValue={studioText} />

      <label htmlFor="contact">Contact presse (Markdown ; vide = « À compléter »)</label>
      <textarea id="contact" name="contact" rows={4} maxLength={2000} defaultValue={contact} />

      <fieldset>
        <legend>Jeux présentés (aucune case cochée = tous les jeux publiés)</legend>
        {games.map((g) => (
          <label key={g.id} className="admin-check" htmlFor={`game-${g.id}`}>
            <input id={`game-${g.id}`} type="checkbox" name="gameIds" value={g.id} defaultChecked={g.selected} />
            {g.name}
            {g.published ? "" : " (brouillon : non affiché)"}
          </label>
        ))}
        {games.length === 0 && <p>Aucun jeu.</p>}
      </fieldset>

      <fieldset>
        <legend>Médias du kit de presse (choisis parmi les médias de l&apos;admin)</legend>
        {media.map((m) => (
          <label key={m.id} className="admin-check" htmlFor={`media-${m.id}`}>
            <input id={`media-${m.id}`} type="checkbox" name="mediaIds" value={m.id} defaultChecked={m.selected} />
            {m.filename} ({m.alt})
          </label>
        ))}
        {media.length === 0 && <p>Aucun média : téléversez d&apos;abord des images dans la page Médias.</p>}
      </fieldset>

      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">Espace presse enregistré.</p>}
      <button type="submit" disabled={pending}>
        Enregistrer
      </button>
    </form>
  );
}
