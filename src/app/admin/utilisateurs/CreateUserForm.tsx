"use client";

import { useActionState } from "react";
import { createUserAction, type CreateUserState } from "../actions";

export default function CreateUserForm() {
  const [state, action, pending] = useActionState<CreateUserState, FormData>(createUserAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>Créer un compte</h2>
      <label htmlFor="name">Nom</label>
      <input id="name" name="name" required maxLength={100} />
      <label htmlFor="email">Adresse e-mail</label>
      <input id="email" name="email" type="email" autoComplete="off" required />
      <label htmlFor="role">Rôle</label>
      <select id="role" name="role" defaultValue="editor">
        <option value="editor">Éditeur</option>
        <option value="owner">Propriétaire</option>
      </select>
      <label htmlFor="password">Mot de passe (12 caractères minimum)</label>
      <input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">Compte créé.</p>}
      <button type="submit" disabled={pending}>
        Créer le compte
      </button>
    </form>
  );
}
