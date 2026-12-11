"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { saveMemberGithubAction, type MemberGithubState } from "./actions";

/** Petit formulaire par ligne : profil GitHub d'un membre (owner). */
export default function MemberGithubForm({ lang, userId, login }: { lang: Lang; userId: string; login: string | null }) {
  const t = adminT(lang);
  const g = t.githubMembers;
  const [state, action, pending] = useActionState<MemberGithubState, FormData>(saveMemberGithubAction, {});
  const id = `github-${userId}`;
  return (
    <form action={action} className="admin-actions">
      <input type="hidden" name="userId" value={userId} />
      <label htmlFor={id} className="sr-only">
        {g.fieldLabel}
      </label>
      <input id={id} name="github" defaultValue={login ?? ""} maxLength={200} placeholder={g.fieldLabel} aria-describedby={`${id}-hint`} data-tour="studio-github" autoComplete="off" />
      <span id={`${id}-hint`} className="sr-only">
        {g.fieldHint}
      </span>
      <button type="submit" className="secondary" disabled={pending}>
        {t.common.save}
      </button>
      {state.error && (
        <span role="alert" className="admin-error">
          {state.error}
        </span>
      )}
      {state.ok && <span role="status">{state.message}</span>}
    </form>
  );
}
