"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import PasswordInput from "@/components/PasswordInput";

export default function LoginForm({ lang }: { lang: Lang }) {
  const t = adminT(lang);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const data = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: data.get("login"), password: data.get("password") }),
      });
      if (res.ok) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      // Le message vient du statut HTTP (l'API répond en français) : il est affiché dans la langue de l'interface.
      setError(
        res.status === 401
          ? t.login.invalidCredentials
          : res.status === 400
            ? t.login.badRequest
            : res.status === 429
              ? t.login.tooManyAttempts
              : res.status === 403
                ? t.login.forbiddenOrigin
                : t.login.failed,
      );
    } catch {
      setError(t.login.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="admin-form" onSubmit={onSubmit} noValidate>
      <label htmlFor="login">{t.login.identifier}</label>
      <input id="login" name="login" type="text" autoComplete="username" autoCapitalize="off" spellCheck={false} required maxLength={254} />
      <label htmlFor="password">{t.common.password}</label>
      <PasswordInput id="password" name="password" showLabel={t.common.showPassword} hideLabel={t.common.hidePassword} autoComplete="current-password" required />
      {error && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {pending ? t.login.pending : t.login.submit}
      </button>
    </form>
  );
}
