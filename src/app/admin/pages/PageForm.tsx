"use client";

import { useActionState } from "react";
import type { Page } from "@/db/schema";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { savePageAction, type SavePageState } from "./actions";

export default function PageForm({ page, lang }: { page?: Page; lang: Lang }) {
  const t = adminT(lang);
  const f = t.pages.form;
  const [state, action, pending] = useActionState<SavePageState, FormData>(savePageAction, {});
  const v = state.values;
  const val = (name: string, fallback: string) => v?.[name] ?? fallback;
  return (
    <form className="admin-form" action={action} noValidate>
      <input type="hidden" name="id" value={page?.id ?? ""} />
      <label htmlFor="title">{t.pages.heading}</label>
      <input id="title" name="title" required maxLength={150} defaultValue={val("title", page?.title ?? "")} />
      <label htmlFor="slug">{f.slug}</label>
      <input id="slug" name="slug" required maxLength={64} pattern="[a-z0-9-]+" defaultValue={val("slug", page?.slug ?? "")} />
      <label htmlFor="body">{f.body}</label>
      <textarea id="body" name="body" rows={16} defaultValue={val("body", page?.body ?? "")} />
      <label className="admin-check" htmlFor="published">
        <input
          id="published"
          name="published"
          type="checkbox"
          defaultChecked={v ? v.published === "on" : (page?.published ?? false)}
        />
        {f.published}
      </label>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {page ? t.common.save : f.create}
      </button>
    </form>
  );
}
