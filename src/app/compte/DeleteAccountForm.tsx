"use client";

import { useActionState } from "react";
import type { Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import PasswordInput from "@/components/PasswordInput";
import { deleteAccountAction } from "./actions";

export default function DeleteAccountForm({ lang }: { lang: Lang }) {
  const [state, formAction, pending] = useActionState(deleteAccountAction, {});
  const t = getDictionary(lang).account;
  return (
    <form className="admin-form" action={formAction}>
      <label htmlFor="delete-password">{t.deletePassword}</label>
      <PasswordInput id="delete-password" name="password" showLabel={getDictionary(lang).common.showPassword} hideLabel={getDictionary(lang).common.hidePassword} autoComplete="current-password" required maxLength={256} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" className="danger" disabled={pending}>
        {pending ? t.deleting : t.deleteConfirm}
      </button>
    </form>
  );
}
