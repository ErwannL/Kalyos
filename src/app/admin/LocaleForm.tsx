"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { LANGS } from "@/i18n/config";
import { setLocaleAction, type LocaleState } from "./actions";

/** Préférence de langue de l'interface d'admin (enregistrée sur le compte de l'utilisateur staff). */
export default function LocaleForm({ lang }: { lang: Lang }) {
  const t = adminT(lang);
  const [state, action, pending] = useActionState<LocaleState, FormData>(setLocaleAction, {});
  return (
    <form action={action} className="admin-actions" aria-label={t.locale.legend}>
      <label>
        {t.locale.label}{" "}
        <select name="locale" defaultValue={lang} data-testid="locale-select">
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {t.locale.names[l]}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="secondary" disabled={pending}>
        {t.locale.submit}
      </button>
      {state.error && (
        <span role="alert" className="admin-error">
          {state.error}
        </span>
      )}
    </form>
  );
}
