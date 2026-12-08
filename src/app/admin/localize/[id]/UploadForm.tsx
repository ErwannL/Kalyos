"use client";

import { useActionState } from "react";
import { uploadFileAction, type FormState } from "../actions";

export default function UploadForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(uploadFileAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>Importer un fichier</h2>
      <input type="hidden" name="projectId" value={projectId} />
      <label htmlFor="file">Fichier .csv (String Table) ou .po (Localization Dashboard), 5 Mo maximum</label>
      <input id="file" name="file" type="file" accept=".csv,.po,text/csv" required />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">Fichier importé.</p>}
      <button type="submit" disabled={pending}>
        Importer
      </button>
    </form>
  );
}
