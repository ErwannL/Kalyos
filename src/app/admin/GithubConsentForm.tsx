"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { setMyGithubPublicAction, type GithubConsentState } from "./github-actions";

/** Accord du membre connecté pour afficher son profil GitHub sur la page studio. */
export default function GithubConsentForm({ lang, login, isPublic }: { lang: Lang; login: string | null; isPublic: boolean }) {
  const t = adminT(lang).githubMembers;
  const [state, action, pending] = useActionState<GithubConsentState, FormData>(setMyGithubPublicAction, {});
  if (!login) return <p data-testid="github-consent-none">{t.consentNone}</p>;
  return (
    <form action={action} className="admin-actions" aria-label={t.consentLegend}>
      <span className="admin-check">
        <input id="githubPublic" name="githubPublic" type="checkbox" defaultChecked={isPublic} />
        <label htmlFor="githubPublic">{t.consentLabel}</label>
      </span>
      <a href={`https://github.com/${login}`} rel="noopener noreferrer">
        {login}
      </a>
      <button type="submit" className="secondary" disabled={pending}>
        {adminT(lang).common.save}
      </button>
      {state.error && (
        <span role="alert" className="admin-error">
          {state.error}
        </span>
      )}
      {state.ok && <span role="status">{t.consentSaved}</span>}
    </form>
  );
}
