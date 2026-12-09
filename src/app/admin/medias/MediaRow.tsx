"use client";

import { useActionState, useState } from "react";
import type { Media } from "@/db/schema";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import ConfirmDelete from "../_components/ConfirmDelete";
import { deleteMediaAction, updateAltAction, type MediaState } from "./actions";

export default function MediaRow({ media, url, canDelete, lang }: { media: Media; url: string; canDelete: boolean; lang: Lang }) {
  const t = adminT(lang);
  const [state, action, pending] = useActionState<MediaState, FormData>(updateAltAction, {});
  const [copied, setCopied] = useState(false);

  async function copy() {
    const full = url.startsWith("/") ? `${window.location.origin}${url}` : url;
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t.media.copyPrompt, full);
    }
  }

  return (
    <tr>
      <td>
        {/* eslint-disable-next-line @next/next/no-img-element -- miniature d'un fichier local */}
        <img className="admin-thumb" src={url} alt={media.alt} />
      </td>
      <td>
        {media.filename}
        <br />
        <code>{url}</code>
        <br />
        <small>
          {media.mime}, {t.media.sizeKo(Math.ceil(media.size / 1024))}
        </small>
      </td>
      <td>
        <form action={action} className="admin-form">
          <input type="hidden" name="id" value={media.id} />
          <label htmlFor={`alt-${media.id}`}>{t.media.alt}</label>
          <input id={`alt-${media.id}`} name="alt" required maxLength={300} defaultValue={media.alt} />
          <button type="submit" className="secondary" disabled={pending}>
            {t.media.saveAlt}
          </button>
          {state.error && (
            <span role="alert" className="admin-error">
              {state.error}
            </span>
          )}
          {state.ok && <span role="status">{t.common.saved}</span>}
        </form>
      </td>
      <td>
        <div className="admin-actions">
          <button type="button" className="secondary" onClick={copy} aria-label={t.media.copyLabel(media.filename)}>
            {copied ? t.media.copied : t.media.copy}
          </button>
          {canDelete && <ConfirmDelete action={deleteMediaAction} id={media.id} name={media.filename} lang={lang} />}
        </div>
      </td>
    </tr>
  );
}
