"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { uploadFileAction, type FormState } from "../actions";

export default function UploadForm({ projectId, lang }: { projectId: string; lang: Lang }) {
  const u = adminT(lang).localize.upload;
  const [state, action, pending] = useActionState<FormState, FormData>(uploadFileAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{u.title}</h2>
      <input type="hidden" name="projectId" value={projectId} />
      <label htmlFor="file">{u.file}</label>
      <input id="file" name="file" type="file" accept=".csv,.po,text/csv" required />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">{u.done}</p>}
      <button type="submit" disabled={pending}>
        {u.submit}
      </button>
    </form>
  );
}
