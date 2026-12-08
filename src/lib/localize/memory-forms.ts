import { z } from "zod";
import { GLOSSARY_CATEGORIES } from "./series-memory/model";
import type { Character, GlossaryEntry, RecurringExpression } from "./series-memory/model";
import { termKey } from "./series-memory/store";

/** Valeur d'un champ texte de formulaire ("" si absent ou fichier). */
const str = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};
const list = (s: string): string[] => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const opt = (s: string): string | undefined => (s.trim() === "" ? undefined : s.trim());

const idField = z.string().trim().max(64);

/** Entrée de glossaire : ne touche qu'à la langue cible du projet, les autres langues sont conservées. */
export function glossaryFromForm(fd: FormData, lang: string, seriesId: string, existing: GlossaryEntry[]) {
  const sourceTerm = str(fd, "sourceTerm").trim();
  const translation = str(fd, "translation").trim();
  if (!sourceTerm) throw new Error("Terme source requis.");
  if (!translation) throw new Error("Traduction requise.");
  const id = idField.parse(str(fd, "id")) || undefined;
  const prev = existing.find((g) => g.id === id) ?? existing.find((g) => termKey(g.sourceTerm) === termKey(sourceTerm));
  const category = z.enum(GLOSSARY_CATEGORIES).catch("other").parse(str(fd, "category"));
  return {
    id: prev?.id ?? id,
    seriesId,
    sourceTerm,
    translations: { ...prev?.translations, [lang]: translation },
    category,
    locked: fd.get("locked") === "on",
    avoid: { ...prev?.avoid, [lang]: list(str(fd, "avoid")) },
    notes: opt(str(fd, "notes")),
  };
}

export function characterFromForm(fd: FormData, lang: string, seriesId: string, existing: Character[]) {
  const sourceName = str(fd, "sourceName").trim();
  if (!sourceName) throw new Error("Nom source requis.");
  const id = idField.parse(str(fd, "id")) || undefined;
  const prev = existing.find((c) => c.id === id);
  const name = str(fd, "name").trim();
  const names = { ...prev?.names };
  if (name) names[lang] = name;
  else delete names[lang];
  return {
    id: prev?.id,
    seriesId,
    sourceName,
    names,
    aliases: list(str(fd, "aliases")),
    gender: z.enum(["male", "female", "other", "unknown"]).optional().catch(undefined).parse(opt(str(fd, "gender"))),
    pronouns: opt(str(fd, "pronouns")),
    register: z.enum(["tutoiement", "vouvoiement", "mixed"]).optional().catch(undefined).parse(opt(str(fd, "register"))),
    verbalTics: list(str(fd, "verbalTics")),
    notes: opt(str(fd, "notes")),
  };
}

export function expressionFromForm(fd: FormData, lang: string, seriesId: string, existing: RecurringExpression[]) {
  const source = str(fd, "source").trim();
  const rendering = str(fd, "rendering").trim();
  if (!source) throw new Error("Expression source requise.");
  if (!rendering) throw new Error("Rendu requis.");
  const id = idField.parse(str(fd, "id")) || undefined;
  const prev = existing.find((e) => e.id === id);
  return {
    id: prev?.id,
    seriesId,
    source,
    renderings: { ...prev?.renderings, [lang]: rendering },
    examples: prev?.examples ?? [],
  };
}
