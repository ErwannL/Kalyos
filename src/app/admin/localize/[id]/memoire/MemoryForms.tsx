"use client";

import { useActionState } from "react";
// Types uniquement : le point d'entrée du paquet embarque du code serveur (node:fs, node:crypto), à ne pas importer à l'exécution côté client.
import type { Character, GlossaryEntry, RecurringExpression } from "@manga/series-memory";
import { saveCharacterAction, saveExpressionAction, saveGlossaryAction, type FormState } from "../../actions";

function Status({ state }: { state: FormState }) {
  return (
    <>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">Enregistré.</p>}
    </>
  );
}

export function GlossaryForm({ projectId, lang, categories, entry }: { projectId: string; lang: string; categories: readonly string[]; entry?: GlossaryEntry }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveGlossaryAction, {});
  const p = entry ? `g-${entry.id}` : "g-new";
  return (
    <form className="admin-form loc-memory-form" action={action} noValidate key={entry ? undefined : state.ok ? "done" : "todo"}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <label htmlFor={`${p}-term`}>Terme source</label>
      <input id={`${p}-term`} name="sourceTerm" required maxLength={200} defaultValue={entry?.sourceTerm ?? ""} />
      <label htmlFor={`${p}-tr`}>Traduction ({lang})</label>
      <input id={`${p}-tr`} name="translation" required maxLength={200} defaultValue={entry?.translations[lang] ?? ""} />
      <label htmlFor={`${p}-cat`}>Catégorie</label>
      <select id={`${p}-cat`} name="category" defaultValue={entry?.category ?? "other"}>
        {categories.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <label className="admin-check">
        <input type="checkbox" name="locked" defaultChecked={entry?.locked ?? false} /> Verrouillé (corrigé automatiquement)
      </label>
      <label htmlFor={`${p}-avoid`}>Rendus à proscrire (séparés par des virgules)</label>
      <input id={`${p}-avoid`} name="avoid" maxLength={500} defaultValue={entry?.avoid[lang]?.join(", ") ?? ""} />
      <label htmlFor={`${p}-notes`}>Notes</label>
      <input id={`${p}-notes`} name="notes" maxLength={500} defaultValue={entry?.notes ?? ""} />
      <Status state={state} />
      <button type="submit" disabled={pending}>
        {entry ? "Mettre à jour le terme" : "Ajouter au glossaire"}
      </button>
    </form>
  );
}

export function CharacterForm({ projectId, lang, entry }: { projectId: string; lang: string; entry?: Character }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCharacterAction, {});
  const p = entry ? `c-${entry.id}` : "c-new";
  return (
    <form className="admin-form loc-memory-form" action={action} noValidate key={entry ? undefined : state.ok ? "done" : "todo"}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <label htmlFor={`${p}-src`}>Nom source</label>
      <input id={`${p}-src`} name="sourceName" required maxLength={200} defaultValue={entry?.sourceName ?? ""} />
      <label htmlFor={`${p}-name`}>Nom traduit ({lang})</label>
      <input id={`${p}-name`} name="name" maxLength={200} defaultValue={entry?.names[lang] ?? ""} />
      <label htmlFor={`${p}-alias`}>Alias (séparés par des virgules)</label>
      <input id={`${p}-alias`} name="aliases" maxLength={500} defaultValue={entry?.aliases.join(", ") ?? ""} />
      <label htmlFor={`${p}-gender`}>Genre</label>
      <select id={`${p}-gender`} name="gender" defaultValue={entry?.gender ?? ""}>
        <option value="">—</option>
        <option value="male">male</option>
        <option value="female">female</option>
        <option value="other">other</option>
        <option value="unknown">unknown</option>
      </select>
      <label htmlFor={`${p}-pron`}>Pronoms</label>
      <input id={`${p}-pron`} name="pronouns" maxLength={100} defaultValue={entry?.pronouns ?? ""} />
      <label htmlFor={`${p}-reg`}>Registre</label>
      <select id={`${p}-reg`} name="register" defaultValue={entry?.register ?? ""}>
        <option value="">—</option>
        <option value="tutoiement">tutoiement</option>
        <option value="vouvoiement">vouvoiement</option>
        <option value="mixed">mixed</option>
      </select>
      <label htmlFor={`${p}-tics`}>Tics verbaux (séparés par des virgules)</label>
      <input id={`${p}-tics`} name="verbalTics" maxLength={500} defaultValue={entry?.verbalTics.join(", ") ?? ""} />
      <label htmlFor={`${p}-notes`}>Notes</label>
      <input id={`${p}-notes`} name="notes" maxLength={500} defaultValue={entry?.notes ?? ""} />
      <Status state={state} />
      <button type="submit" disabled={pending}>
        {entry ? "Mettre à jour le personnage" : "Ajouter le personnage"}
      </button>
    </form>
  );
}

export function ExpressionForm({ projectId, lang, entry }: { projectId: string; lang: string; entry?: RecurringExpression }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveExpressionAction, {});
  const p = entry ? `x-${entry.id}` : "x-new";
  return (
    <form className="admin-form loc-memory-form" action={action} noValidate key={entry ? undefined : state.ok ? "done" : "todo"}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <label htmlFor={`${p}-src`}>Expression source</label>
      <input id={`${p}-src`} name="source" required maxLength={300} defaultValue={entry?.source ?? ""} />
      <label htmlFor={`${p}-rend`}>Rendu ({lang})</label>
      <input id={`${p}-rend`} name="rendering" required maxLength={300} defaultValue={entry?.renderings[lang] ?? ""} />
      <Status state={state} />
      <button type="submit" disabled={pending}>
        {entry ? "Mettre à jour l'expression" : "Ajouter l'expression"}
      </button>
    </form>
  );
}
