"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { togglePublishedAction, type PublishState } from "./actions";

/** « Publier » peut être refusé (niveau plein) : le motif s'affiche dans la ligne du jeu. */
export default function PublishButton({ id, name, published, lang }: { id: string; name: string; published: boolean; lang: Lang }) {
  const t = adminT(lang).games;
  const [state, action, pending] = useActionState<PublishState, FormData>(togglePublishedAction, {});
  return (
    <>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="published" value={String(!published)} />
        <button type="submit" className="secondary" disabled={pending} aria-label={published ? t.unpublishLabel(name) : t.publishLabel(name)}>
          {published ? t.unpublish : t.publish}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="admin-error admin-row-error">
          {state.error}
        </p>
      )}
    </>
  );
}
