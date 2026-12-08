/**
 * Texte de consentement affiché à côté de la case (jamais pré-cochée). Toute modification du sens du texte
 * doit s'accompagner d'une nouvelle version : elle est enregistrée avec chaque consentement.
 */
export const CONSENT_TEXT_VERSION = "2026-12-08-newsletter-v1";

/** Durée de validité du lien de confirmation, et délai de purge des inscriptions non confirmées. */
export const CONFIRM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function consentText(gameName?: string): string {
  const objet = gameName
    ? `des informations sur le jeu « ${gameName} » (annonces, ouverture des tests, sortie)`
    : "la newsletter du studio Kalyos (actualités et annonces de nos jeux)";
  return (
    `J'accepte de recevoir par e-mail ${objet}, environ un message par mois au plus. ` +
    "Mon adresse e-mail est la seule donnée collectée ; elle est conservée jusqu'à ma désinscription, " +
    "que je peux faire à tout moment en un clic grâce au lien présent dans chaque e-mail."
  );
}
