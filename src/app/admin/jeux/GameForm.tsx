"use client";

import { useActionState } from "react";
import type { Game, Media } from "@/db/schema";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { saveGameAction, type SaveGameState } from "./actions";

export default function GameForm({ game, medias, lang }: { game?: Game; medias: Media[]; lang: Lang }) {
  const t = adminT(lang);
  const f = t.games.form;
  const [state, action, pending] = useActionState<SaveGameState, FormData>(saveGameAction, {});
  const v = state.values;
  const val = (name: string, fallback: string) => v?.[name] ?? fallback;
  const checked = (name: string, fallback: boolean) => (v ? v[name] === "on" : fallback);
  return (
    <form className="admin-form" action={action} noValidate>
      <input type="hidden" name="id" value={game?.id ?? ""} />
      <label htmlFor="name">{t.common.name}</label>
      <input id="name" name="name" required maxLength={100} defaultValue={val("name", game?.name ?? "")} />
      <label htmlFor="slug">{f.slug}</label>
      <input id="slug" name="slug" required maxLength={64} pattern="[a-z0-9-]+" defaultValue={val("slug", game?.slug ?? "")} />
      <label htmlFor="pitch">{f.pitch}</label>
      <input id="pitch" name="pitch" required maxLength={300} defaultValue={val("pitch", game?.pitch ?? "")} />
      <label htmlFor="description">{f.description}</label>
      <textarea id="description" name="description" defaultValue={val("description", game?.description ?? "")} />
      <label htmlFor="status">{t.common.status}</label>
      <select id="status" name="status" defaultValue={val("status", game?.status ?? "en-projet")}>
        <option value="en-cours">{t.games.statuses["en-cours"]}</option>
        <option value="en-projet">{t.games.statuses["en-projet"]}</option>
        <option value="sorti">{t.games.statuses.sorti}</option>
      </select>
      <label htmlFor="genre">{f.genre}</label>
      <input id="genre" name="genre" required maxLength={60} defaultValue={val("genre", game?.genre ?? "")} />
      <label htmlFor="accentColor">{f.accentColor}</label>
      <input id="accentColor" name="accentColor" type="color" defaultValue={val("accentColor", game?.accentColor ?? "#ff4a1c")} />
      <label htmlFor="externalUrl">{f.externalUrl}</label>
      <input id="externalUrl" name="externalUrl" type="url" defaultValue={val("externalUrl", game?.externalUrl ?? "")} />
      <label htmlFor="githubRepo">{f.githubRepo}</label>
      <input
        id="githubRepo"
        name="githubRepo"
        maxLength={140}
        placeholder="ErwannL/idleproject"
        pattern="[A-Za-z0-9_.\-]+/[A-Za-z0-9_.\-]+"
        defaultValue={val("githubRepo", game?.githubRepo ?? "")}
      />
      <label htmlFor="coverMediaId">{f.cover}</label>
      <select id="coverMediaId" name="coverMediaId" defaultValue={val("coverMediaId", game?.coverMediaId ?? "")}>
        <option value="">{f.coverNone}</option>
        {medias.map((m) => (
          <option key={m.id} value={m.id}>
            {m.filename} ({m.alt})
          </option>
        ))}
      </select>
      <label className="admin-check" htmlFor="placeholder">
        <input id="placeholder" name="placeholder" type="checkbox" defaultChecked={checked("placeholder", game?.placeholder ?? false)} />
        {f.placeholder}
      </label>
      <label className="admin-check" htmlFor="published">
        <input id="published" name="published" type="checkbox" defaultChecked={checked("published", game?.published ?? false)} />
        {f.published}
      </label>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {game ? t.common.save : f.create}
      </button>
    </form>
  );
}
