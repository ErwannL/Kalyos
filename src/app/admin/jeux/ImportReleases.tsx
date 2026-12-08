"use client";

import { useActionState } from "react";
import { importReleasesAction, type ImportReleasesState } from "./actions";

export default function ImportReleases({ gameId, repo }: { gameId: string; repo: string | null }) {
  const [state, action, pending] = useActionState<ImportReleasesState, FormData>(importReleasesAction, {});
  return (
    <form className="admin-form" action={action}>
      <h2>Releases GitHub</h2>
      <input type="hidden" name="id" value={gameId} />
      <p>
        {repo
          ? `Importe les 20 dernières releases publiées de ${repo} (brouillons ignorés).`
          : "Renseignez et enregistrez un repo GitHub pour importer ses releases."}
      </p>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.message && <p role="status">{state.message}</p>}
      <button type="submit" disabled={pending || !repo}>
        Importer les releases
      </button>
    </form>
  );
}
