"use client";

import Link from "next/link";
import { useActionState } from "react";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import type { FormState } from "./actions";

type Props = {
  mode: "register" | "login";
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  lang: Lang;
  /** Longueur minimale du mot de passe (inscription), fournie par le serveur pour ne pas embarquer zod/drizzle côté client. */
  minPasswordLength: number;
};

export default function AuthForm({ mode, action, lang, minPasswordLength }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const register = mode === "register";
  const t = getDictionary(lang).auth;
  return (
    <form className="admin-form" action={formAction}>
      <label htmlFor="email">{t.email}</label>
      <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      {register && (
        <>
          <label htmlFor="displayName">{t.displayName}</label>
          <input id="displayName" name="displayName" type="text" autoComplete="nickname" required minLength={2} maxLength={32} />
        </>
      )}
      <label htmlFor="password">{register ? t.passwordMin(minPasswordLength) : t.password}</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete={register ? "new-password" : "current-password"}
        required
        minLength={register ? minPasswordLength : undefined}
        maxLength={256}
      />
      {register && (
        <div className="admin-check">
          <input id="consent" name="consent" type="checkbox" required />
          <label htmlFor="consent">
            {t.consentBefore} <Link href={localizePath(lang, "/confidentialite")}>{t.consentLink}</Link> {t.consentAfter}
          </label>
        </div>
      )}
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {register ? (pending ? t.creating : t.createAccount) : pending ? t.loggingIn : t.logIn}
      </button>
    </form>
  );
}
