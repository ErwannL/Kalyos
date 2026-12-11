"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { importAuditAction, type ImportAuditState } from "./actions";

export default function ImportForm({ lang }: { lang: Lang }) {
  const g = adminT(lang).githubLinks.import;
  const [state, action, pending] = useActionState<ImportAuditState, FormData>(importAuditAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{g.title}</h2>
      <label htmlFor="audit-json">{g.json}</label>
      <textarea id="audit-json" name="json" rows={10} required spellCheck={false} autoComplete="off" />
      <label htmlFor="audit-orqea">{g.orqea}</label>
      <input id="audit-orqea" name="orqeaCardUrl" type="url" maxLength={500} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {g.submit}
      </button>
    </form>
  );
}
