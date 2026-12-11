"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { createUserAction, type CreateUserState } from "../actions";
import PasswordInput from "@/components/PasswordInput";

export default function CreateUserForm({ lang }: { lang: Lang }) {
  const t = adminT(lang);
  const [state, action, pending] = useActionState<CreateUserState, FormData>(createUserAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{t.users.createTitle}</h2>
      <label htmlFor="name">{t.common.name}</label>
      <input id="name" name="name" required maxLength={100} />
      <label htmlFor="email">{t.common.emailAddress}</label>
      <input id="email" name="email" type="email" autoComplete="off" required />
      <label htmlFor="role">{t.common.role}</label>
      <select id="role" name="role" defaultValue="editor">
        <option value="editor">{t.common.editor}</option>
        <option value="owner">{t.common.owner}</option>
      </select>
      <label htmlFor="password">{t.users.password}</label>
      <PasswordInput id="password" name="password" showLabel={t.common.showPassword} hideLabel={t.common.hidePassword} autoComplete="new-password" minLength={12} required />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">{t.users.created}</p>}
      <button type="submit" disabled={pending}>
        {t.users.create}
      </button>
    </form>
  );
}
