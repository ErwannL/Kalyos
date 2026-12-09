import { DEFAULT_LANG, INTL_LOCALE, type Lang } from "./config";
import { en } from "./en";
import { fr, type Dictionary } from "./fr";

export type { Dictionary } from "./fr";
export * from "./config";

export const dictionaries: Record<Lang, Dictionary> = { fr, en };

export const getDictionary = (lang: Lang): Dictionary => dictionaries[lang] ?? dictionaries[DEFAULT_LANG];

/** Formateur de date dans la langue de l'interface. */
export const dateFormatter = (lang: Lang, timeZone: string) =>
  new Intl.DateTimeFormat(INTL_LOCALE[lang], { dateStyle: "long", timeZone });

/**
 * Messages de validation renvoyés par la couche métier (en français, partagés avec l'API). En anglais, un message connu est
 * traduit ; un message inconnu devient un message générique plutôt que de laisser du français dans l'interface.
 */
export function localizeMessage(lang: Lang, message: string, passwordMin: number): string {
  if (lang === DEFAULT_LANG) return message;
  const t = getDictionary(lang).errors;
  const known: Record<string, string> = {
    [fr.errors.invalidEmail]: t.invalidEmail,
    [fr.errors.subscribeConsent]: t.subscribeConsent,
    [fr.errors.gameNotOpen]: t.gameNotOpen,
    [fr.errors.invalidForm]: t.invalidForm,
    [fr.errors.invalidData]: t.invalidData,
    [fr.errors.displayNameShort]: t.displayNameShort,
    [fr.errors.displayNameLong]: t.displayNameLong,
    [fr.errors.displayNameChars]: t.displayNameChars,
    [fr.errors.passwordShort(passwordMin)]: t.passwordShort(passwordMin),
    [fr.errors.passwordLong]: t.passwordLong,
    [fr.errors.registerConsent]: t.registerConsent,
    [fr.errors.passwordMissing]: t.passwordMissing,
  };
  return known[message] ?? t.invalidData;
}
