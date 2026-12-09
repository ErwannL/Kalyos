"use client";

import { useState } from "react";
import { localizePath, type Lang } from "@/i18n/config";
import { rememberLang } from "@/i18n/cookie";

type Texts = { region: string; text: string; switchTo: string; dismiss: string };

/**
 * Bandeau discret qui SUGGÈRE l'autre langue (Accept-Language à la première visite, ou choix mémorisé). Aucune redirection.
 * Rédigé dans la langue suggérée, pour être compris de celui à qui il s'adresse. Les deux boutons mémorisent le choix
 * (cookie fonctionnel `kalyos_lang`) : le bandeau ne revient pas.
 */
export default function LanguageSuggestion({
  current,
  suggested,
  path,
  texts,
}: {
  current: Lang;
  suggested: Lang;
  path: string;
  texts: Texts;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div className="lang-suggestion" role="region" aria-label={texts.region} lang={suggested} data-testid="lang-suggestion">
      <p>{texts.text}</p>
      <a className="btn" href={localizePath(suggested, path)} hrefLang={suggested} onClick={() => rememberLang(suggested)}>
        {texts.switchTo}
      </a>
      <button
        type="button"
        className="lang-suggestion-dismiss"
        onClick={() => {
          rememberLang(current);
          setHidden(true);
        }}
      >
        {texts.dismiss}
      </button>
    </div>
  );
}
