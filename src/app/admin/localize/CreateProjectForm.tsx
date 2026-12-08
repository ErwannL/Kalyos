"use client";

import { useActionState } from "react";
import { createProjectAction, type FormState } from "./actions";

export default function CreateProjectForm({ games }: { games: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createProjectAction, {});
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>Nouveau projet</h2>
      <label htmlFor="name">Nom du projet</label>
      <input id="name" name="name" required maxLength={120} />
      <label htmlFor="sourceLang">Langue source (ex. en)</label>
      <input id="sourceLang" name="sourceLang" maxLength={16} defaultValue="en" />
      <label htmlFor="targetLang">Langue cible (ex. fr)</label>
      <input id="targetLang" name="targetLang" required maxLength={16} defaultValue="fr" />
      <label htmlFor="gameId">Jeu lié (facultatif)</label>
      <select id="gameId" name="gameId" defaultValue="">
        <option value="">Aucun</option>
        {games.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <label htmlFor="description">Description (facultatif)</label>
      <input id="description" name="description" maxLength={1000} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        Créer le projet
      </button>
    </form>
  );
}
