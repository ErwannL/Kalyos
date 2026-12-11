"use client";

import Link from "next/link";
import { useActionState } from "react";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import PasswordInput from "@/components/PasswordInput";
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
  const dict = getDictionary(lang);
  const t = dict.auth;
  return (
    <form className="admin-form" action={formAction}>
      {register ? (
        <>
          <label htmlFor="email">{t.email}</label>
          <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
          <label htmlFor="username">{t.username}</label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            required
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_\-]{3,20}"
            aria-describedby="username-hint"
          />
          <p id="username-hint">
            {t.usernameHint}
          </p>
        </>
      ) : (
        <>
          <label htmlFor="login">{t.login}</label>
          <input id="login" name="login" type="text" autoComplete="username" required maxLength={254} />
        </>
      )}
      <label htmlFor="password">{register ? t.passwordMin(minPasswordLength) : t.password}</label>
      <PasswordInput
        id="password"
        name="password"
        showLabel={dict.common.showPassword}
        hideLabel={dict.common.hidePassword}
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
