"use client";

import { useActionState } from "react";
import { uploadMediaAction, type MediaState } from "./actions";

export default function UploadForm() {
  const [state, action, pending] = useActionState<MediaState, FormData>(uploadMediaAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>Téléverser une image</h2>
      <label htmlFor="file">Fichier (PNG, JPEG, WebP ou AVIF, 5 Mo maximum)</label>
      <input id="file" name="file" type="file" accept="image/png,image/jpeg,image/webp,image/avif" required />
      <label htmlFor="alt">Texte alternatif</label>
      <input id="alt" name="alt" required maxLength={300} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">Image téléversée.</p>}
      <button type="submit" disabled={pending}>
        Téléverser
      </button>
    </form>
  );
}
