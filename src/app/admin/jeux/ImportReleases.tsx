"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { importReleasesAction, type ImportReleasesState } from "./actions";

export default function ImportReleases({ gameId, repo, lang }: { gameId: string; repo: string | null; lang: Lang }) {
  const t = adminT(lang).games.releases;
  const [state, action, pending] = useActionState<ImportReleasesState, FormData>(importReleasesAction, {});
  return (
    <form className="admin-form" action={action}>
      <h2>{t.title}</h2>
      <input type="hidden" name="id" value={gameId} />
      <p>
        {repo ? t.withRepo(repo) : t.withoutRepo}
      </p>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.message && <p role="status">{state.message}</p>}
      <button type="submit" disabled={pending || !repo}>
        {t.import}
      </button>
    </form>
  );
}
