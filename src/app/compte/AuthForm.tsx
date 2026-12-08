"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "./actions";

type Props = {
  mode: "register" | "login";
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
};

export default function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const register = mode === "register";
  return (
    <form className="admin-form" action={formAction}>
      <label htmlFor="email">Adresse e-mail</label>
      <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      {register && (
        <>
          <label htmlFor="displayName">Pseudo</label>
          <input id="displayName" name="displayName" type="text" autoComplete="nickname" required minLength={2} maxLength={32} />
        </>
      )}
      <label htmlFor="password">Mot de passe{register ? " (12 caractères minimum)" : ""}</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete={register ? "new-password" : "current-password"}
        required
        minLength={register ? 12 : undefined}
        maxLength={256}
      />
      {register && (
        <div className="admin-check">
          <input id="consent" name="consent" type="checkbox" required />
          <label htmlFor="consent">
            J&apos;ai lu la <Link href="/confidentialite">politique de confidentialité</Link> et j&apos;accepte que Kalyos
            traite mes données (e-mail, pseudo, progression de jeu) pour gérer mon compte joueur.
          </label>
        </div>
      )}
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {register ? (pending ? "Création…" : "Créer mon compte") : pending ? "Connexion…" : "Se connecter"}
      </button>
    </form>
  );
}
