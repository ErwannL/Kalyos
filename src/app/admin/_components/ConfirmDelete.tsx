"use client";

import { useState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";

/** Suppression en deux temps : un premier clic demande confirmation, le second envoie l'action. */
export default function ConfirmDelete({
  action,
  id,
  name,
  lang,
  fields = {},
}: {
  action: (formData: FormData) => Promise<void>;
  id: string;
  name: string;
  /** Langue de l'admin de l'utilisateur. */
  lang: Lang;
  /** Champs cachés supplémentaires envoyés avec l'action (ex. l'identifiant du jeu parent). */
  fields?: Record<string, string>;
}) {
  const t = adminT(lang);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="danger" onClick={() => setConfirming(true)} aria-label={t.confirmDelete.deleteLabel(name)}>
        {t.common.delete}
      </button>
    );
  }
  return (
    <form action={action} className="admin-actions" role="group" aria-label={t.confirmDelete.confirmGroup(name)}>
      <input type="hidden" name="id" value={id} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <span>{t.confirmDelete.question(name)}</span>
      <button type="submit" className="danger">
        {t.confirmDelete.confirm}
      </button>
      <button type="button" className="secondary" onClick={() => setConfirming(false)}>
        {t.common.cancel}
      </button>
    </form>
  );
}
