"use client";

import { localizePath, type Lang } from "@/i18n/config";
import { rememberLang } from "@/i18n/cookie";

/**
 * Sélecteur de langue : un simple lien vers la même page dans l'autre langue (fonctionne sans JavaScript).
 * Le clic mémorise le choix dans le cookie fonctionnel `kalyos_lang` (préférence, aucune donnée personnelle).
 * Lien natif (pas `next/link`) : changement de `<html lang>`, donc rechargement complet voulu.
 */
export default function LanguageSwitcher({
  lang,
  path,
  label,
  names,
}: {
  lang: Lang;
  path: string;
  label: string;
  names: Record<Lang, string>;
}) {
  const target: Lang = lang === "fr" ? "en" : "fr";
  return (
    <a
      href={localizePath(target, path)}
      hrefLang={target}
      lang={target}
      title={label}
      data-testid="language-switcher"
      onClick={() => rememberLang(target)}
    >
      {names[target]}
    </a>
  );
}
