"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { savePressAction, type SavePressState } from "./actions";

export interface PressFormProps {
  lang: Lang;
  studioText: string;
  contact: string;
  media: { id: string; filename: string; alt: string; url: string; selected: boolean }[];
  games: { id: string; name: string; published: boolean; selected: boolean }[];
}

export default function PressForm({ lang, studioText, contact, media, games }: PressFormProps) {
  const t = adminT(lang);
  const [state, action, pending] = useActionState<SavePressState, FormData>(savePressAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <label htmlFor="studioText">{t.press.studioText}</label>
      <textarea id="studioText" name="studioText" rows={8} maxLength={10000} defaultValue={studioText} />

      <label htmlFor="contact">{t.press.contact}</label>
      <textarea id="contact" name="contact" rows={4} maxLength={2000} defaultValue={contact} />

      <fieldset>
        <legend>{t.press.gamesLegend}</legend>
        {games.map((g) => (
          <label key={g.id} className="admin-check" htmlFor={`game-${g.id}`}>
            <input id={`game-${g.id}`} type="checkbox" name="gameIds" value={g.id} defaultChecked={g.selected} />
            {g.name}
            {g.published ? "" : t.press.draftNote}
          </label>
        ))}
        {games.length === 0 && <p>{t.press.noGames}</p>}
      </fieldset>

      <fieldset>
        <legend>{t.press.mediaLegend}</legend>
        {media.map((m) => (
          <label key={m.id} className="admin-check" htmlFor={`media-${m.id}`}>
            <input id={`media-${m.id}`} type="checkbox" name="mediaIds" value={m.id} defaultChecked={m.selected} />
            {m.filename} ({m.alt})
          </label>
        ))}
        {media.length === 0 && <p>{t.press.noMedia}</p>}
      </fieldset>

      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">{t.press.saved}</p>}
      <button type="submit" disabled={pending}>
        {t.common.save}
      </button>
    </form>
  );
}
