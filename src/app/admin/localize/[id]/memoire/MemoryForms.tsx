"use client";

import { useActionState } from "react";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
// Types uniquement : le point d'entrée du paquet embarque du code serveur (node:fs, node:crypto), à ne pas importer à l'exécution côté client.
import type { Character, GlossaryEntry, RecurringExpression } from "@manga/series-memory";
import { saveCharacterAction, saveExpressionAction, saveGlossaryAction, type FormState } from "../../actions";

function Status({ state, ui }: { state: FormState; ui: Lang }) {
  return (
    <>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      {state.ok && <p role="status">{adminT(ui).common.saved}</p>}
    </>
  );
}

export function GlossaryForm({ projectId, lang, ui, categories, entry }: { projectId: string; lang: string; ui: Lang; categories: readonly string[]; entry?: GlossaryEntry }) {
  const m = adminT(ui).localize.memory;
  const [state, action, pending] = useActionState<FormState, FormData>(saveGlossaryAction, {});
  const p = entry ? `g-${entry.id}` : "g-new";
  return (
    <form className="admin-form loc-memory-form" action={action} noValidate key={entry ? undefined : state.ok ? "done" : "todo"}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <label htmlFor={`${p}-term`}>{m.sourceTerm}</label>
      <input id={`${p}-term`} name="sourceTerm" required maxLength={200} defaultValue={entry?.sourceTerm ?? ""} />
      <label htmlFor={`${p}-tr`}>{m.translationIn(lang)}</label>
      <input id={`${p}-tr`} name="translation" required maxLength={200} defaultValue={entry?.translations[lang] ?? ""} />
      <label htmlFor={`${p}-cat`}>{m.category}</label>
      <select id={`${p}-cat`} name="category" defaultValue={entry?.category ?? "other"}>
        {categories.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <label className="admin-check">
        <input type="checkbox" name="locked" defaultChecked={entry?.locked ?? false} /> {m.lockedLabel}
      </label>
      <label htmlFor={`${p}-avoid`}>{m.avoid}</label>
      <input id={`${p}-avoid`} name="avoid" maxLength={500} defaultValue={entry?.avoid[lang]?.join(", ") ?? ""} />
      <label htmlFor={`${p}-notes`}>{adminT(ui).common.notes}</label>
      <input id={`${p}-notes`} name="notes" maxLength={500} defaultValue={entry?.notes ?? ""} />
      <Status state={state} ui={ui} />
      <button type="submit" disabled={pending}>
        {entry ? m.updateTerm : m.addTerm}
      </button>
    </form>
  );
}

export function CharacterForm({ projectId, lang, ui, entry }: { projectId: string; lang: string; ui: Lang; entry?: Character }) {
  const m = adminT(ui).localize.memory;
  const [state, action, pending] = useActionState<FormState, FormData>(saveCharacterAction, {});
  const p = entry ? `c-${entry.id}` : "c-new";
  return (
    <form className="admin-form loc-memory-form" action={action} noValidate key={entry ? undefined : state.ok ? "done" : "todo"}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <label htmlFor={`${p}-src`}>{m.sourceName}</label>
      <input id={`${p}-src`} name="sourceName" required maxLength={200} defaultValue={entry?.sourceName ?? ""} />
      <label htmlFor={`${p}-name`}>{m.translatedName(lang)}</label>
      <input id={`${p}-name`} name="name" maxLength={200} defaultValue={entry?.names[lang] ?? ""} />
      <label htmlFor={`${p}-alias`}>{m.aliases}</label>
      <input id={`${p}-alias`} name="aliases" maxLength={500} defaultValue={entry?.aliases.join(", ") ?? ""} />
      <label htmlFor={`${p}-gender`}>{m.gender}</label>
      <select id={`${p}-gender`} name="gender" defaultValue={entry?.gender ?? ""}>
        <option value="">—</option>
        <option value="male">{m.genders.male}</option>
        <option value="female">{m.genders.female}</option>
        <option value="other">{m.genders.other}</option>
        <option value="unknown">{m.genders.unknown}</option>
      </select>
      <label htmlFor={`${p}-pron`}>{m.pronouns}</label>
      <input id={`${p}-pron`} name="pronouns" maxLength={100} defaultValue={entry?.pronouns ?? ""} />
      <label htmlFor={`${p}-reg`}>{m.register}</label>
      <select id={`${p}-reg`} name="register" defaultValue={entry?.register ?? ""}>
        <option value="">—</option>
        <option value="tutoiement">{m.registers.tutoiement}</option>
        <option value="vouvoiement">{m.registers.vouvoiement}</option>
        <option value="mixed">{m.registers.mixed}</option>
      </select>
      <label htmlFor={`${p}-tics`}>{m.tics}</label>
      <input id={`${p}-tics`} name="verbalTics" maxLength={500} defaultValue={entry?.verbalTics.join(", ") ?? ""} />
      <label htmlFor={`${p}-notes`}>{adminT(ui).common.notes}</label>
      <input id={`${p}-notes`} name="notes" maxLength={500} defaultValue={entry?.notes ?? ""} />
      <Status state={state} ui={ui} />
      <button type="submit" disabled={pending}>
        {entry ? m.updateCharacter : m.addCharacter}
      </button>
    </form>
  );
}

export function ExpressionForm({ projectId, lang, ui, entry }: { projectId: string; lang: string; ui: Lang; entry?: RecurringExpression }) {
  const m = adminT(ui).localize.memory;
  const [state, action, pending] = useActionState<FormState, FormData>(saveExpressionAction, {});
  const p = entry ? `x-${entry.id}` : "x-new";
  return (
    <form className="admin-form loc-memory-form" action={action} noValidate key={entry ? undefined : state.ok ? "done" : "todo"}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <label htmlFor={`${p}-src`}>{m.sourceExpression}</label>
      <input id={`${p}-src`} name="source" required maxLength={300} defaultValue={entry?.source ?? ""} />
      <label htmlFor={`${p}-rend`}>{m.renderingIn(lang)}</label>
      <input id={`${p}-rend`} name="rendering" required maxLength={300} defaultValue={entry?.renderings[lang] ?? ""} />
      <Status state={state} ui={ui} />
      <button type="submit" disabled={pending}>
        {entry ? m.updateExpression : m.addExpression}
      </button>
    </form>
  );
}
