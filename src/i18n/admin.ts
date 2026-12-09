import type { Lang } from "./config";
import { DEFAULT_LANG } from "./config";
import { getDictionary } from "./index";
import type { AdminDictionary } from "./admin-fr";

/** Textes de l'admin dans la langue (préférence `users.locale`). Le français est le repli. */
export const adminT = (lang: Lang): AdminDictionary => getDictionary(lang).admin;

/**
 * Messages de la couche métier (français, partagés avec l'API) affichés dans l'admin. En français, le message est gardé tel quel.
 * En anglais, un message connu est traduit ; « X introuvable. » aussi ; un message inconnu devient un message générique plutôt
 * que de laisser du français dans l'interface.
 */
export function localizeAdminMessage(lang: Lang, message: string): string {
  const t = adminT(lang).errors;
  if (!message) return t.generic;
  if (lang === DEFAULT_LANG) return message;
  const known = t.known[message];
  if (known) return known;
  const notFound = /^(.+) introuvable\.$/.exec(message);
  if (notFound) return t.notFound(t.things[notFound[1]!] ?? t.things["Élément"]!);
  const quota = /^Quota journalier d'IA dépassé : (\d+) tokens déjà consommés aujourd'hui, (\d+) estimés pour cette traduction, limite (\d+)\./.exec(message);
  if (quota) return t.quota(Number(quota[1]), Number(quota[2]), Number(quota[3]));
  return t.generic;
}
