"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { LOC_STATES, type LocEntry } from "@/db/schema";
import { updateEntryAction, type FormState } from "./actions";

type Entry = Pick<LocEntry, "id" | "key" | "target" | "state" | "notes">;

export default function EntryForm({ entry, lang }: { entry: Entry; lang: Lang }) {
  const t = adminT(lang);
  const e = t.localize.entry;
  const [state, action, pending] = useActionState<FormState, FormData>(updateEntryAction, {});
  return (
    <form action={action} className="loc-entry-form">
      <input type="hidden" name="id" value={entry.id} />
      <textarea name="target" aria-label={e.translationOf(entry.key)} defaultValue={entry.target} rows={2} maxLength={20000} />
      <label>
        <span className="sr-only">{e.stateOf(entry.key)}</span>
        <select name="state" aria-label={e.stateOf(entry.key)} defaultValue={entry.state}>
          {LOC_STATES.map((s) => (
            <option key={s} value={s}>
              {t.localize.states[s] ?? s}
            </option>
          ))}
        </select>
      </label>
      <input name="notes" aria-label={e.notesOf(entry.key)} placeholder={t.common.notes} defaultValue={entry.notes} maxLength={2000} />
      <button type="submit" disabled={pending} aria-label={e.saveLabel(entry.key)}>
        {t.common.save}
      </button>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">{t.common.saved}</p>}
    </form>
  );
}
