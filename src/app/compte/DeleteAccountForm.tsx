"use client";

import { useActionState } from "react";
import { deleteAccountAction } from "./actions";

export default function DeleteAccountForm() {
  const [state, formAction, pending] = useActionState(deleteAccountAction, {});
  return (
    <form className="admin-form" action={formAction}>
      <label htmlFor="delete-password">Mot de passe (confirmation)</label>
      <input id="delete-password" name="password" type="password" autoComplete="current-password" required maxLength={256} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" className="danger" disabled={pending}>
        {pending ? "Suppression…" : "Supprimer définitivement mon compte"}
      </button>
    </form>
  );
}
