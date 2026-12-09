"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { uploadMediaAction, type MediaState } from "./actions";

export default function UploadForm({ lang }: { lang: Lang }) {
  const t = adminT(lang);
  const [state, action, pending] = useActionState<MediaState, FormData>(uploadMediaAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{t.media.uploadTitle}</h2>
      <label htmlFor="file">{t.media.uploadFile}</label>
      <input id="file" name="file" type="file" accept="image/png,image/jpeg,image/webp,image/avif" required />
      <label htmlFor="alt">{t.media.alt}</label>
      <input id="alt" name="alt" required maxLength={300} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">{t.media.uploaded}</p>}
      <button type="submit" disabled={pending}>
        {t.media.upload}
      </button>
    </form>
  );
}
