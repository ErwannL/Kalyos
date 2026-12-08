"use client";

import { useActionState } from "react";
import { LOC_STATES, type LocEntry } from "@/db/schema";
import { updateEntryAction, type FormState } from "./actions";

type Entry = Pick<LocEntry, "id" | "key" | "target" | "state" | "notes">;

export default function EntryForm({ entry }: { entry: Entry }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateEntryAction, {});
  return (
    <form action={action} className="loc-entry-form">
      <input type="hidden" name="id" value={entry.id} />
      <textarea name="target" aria-label={`Traduction de ${entry.key}`} defaultValue={entry.target} rows={2} maxLength={20000} />
      <label>
        <span className="sr-only">État de {entry.key}</span>
        <select name="state" aria-label={`État de ${entry.key}`} defaultValue={entry.state}>
          {LOC_STATES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <input name="notes" aria-label={`Notes de ${entry.key}`} placeholder="Notes" defaultValue={entry.notes} maxLength={2000} />
      <button type="submit" disabled={pending} aria-label={`Enregistrer ${entry.key}`}>
        Enregistrer
      </button>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">Enregistré.</p>}
    </form>
  );
}
