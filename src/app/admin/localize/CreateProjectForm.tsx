"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { createProjectAction, type FormState } from "./actions";

export default function CreateProjectForm({ games, lang }: { games: { id: string; name: string }[]; lang: Lang }) {
  const c = adminT(lang).localize.create;
  const t = adminT(lang);
  const [state, action, pending] = useActionState<FormState, FormData>(createProjectAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{c.title}</h2>
      <label htmlFor="name">{c.name}</label>
      <input id="name" name="name" required maxLength={120} />
      <label htmlFor="sourceLang">{c.source}</label>
      <input id="sourceLang" name="sourceLang" maxLength={16} defaultValue="en" />
      <label htmlFor="targetLang">{c.target}</label>
      <input id="targetLang" name="targetLang" required maxLength={16} defaultValue="fr" />
      <label htmlFor="gameId">{c.game}</label>
      <select id="gameId" name="gameId" defaultValue="">
        <option value="">{t.common.none}</option>
        {games.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <label htmlFor="description">{c.description}</label>
      <input id="description" name="description" maxLength={1000} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {c.submit}
      </button>
    </form>
  );
}
