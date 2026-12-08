"use client";

import { useState } from "react";

/** Suppression en deux temps : un premier clic demande confirmation, le second envoie l'action. */
export default function ConfirmDelete({
  action,
  id,
  name,
  fields = {},
}: {
  action: (formData: FormData) => Promise<void>;
  id: string;
  name: string;
  /** Champs cachés supplémentaires envoyés avec l'action (ex. l'identifiant du jeu parent). */
  fields?: Record<string, string>;
}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="danger" onClick={() => setConfirming(true)} aria-label={`Supprimer ${name}`}>
        Supprimer
      </button>
    );
  }
  return (
    <form action={action} className="admin-actions" role="group" aria-label={`Confirmer la suppression de ${name}`}>
      <input type="hidden" name="id" value={id} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <span>Supprimer « {name} » définitivement ?</span>
      <button type="submit" className="danger">
        Confirmer la suppression
      </button>
      <button type="button" className="secondary" onClick={() => setConfirming(false)}>
        Annuler
      </button>
    </form>
  );
}
