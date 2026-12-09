import type { Lang } from "@/i18n/config";
import { fr } from "@/i18n/fr";

/**
 * Texte de consentement affiché à côté de la case (jamais pré-cochée). Toute modification du sens du texte
 * doit s'accompagner d'une nouvelle version : elle est enregistrée avec chaque consentement.
 */
export const CONSENT_TEXT_VERSION = "2026-12-08-newsletter-v1";

/** Durée de validité du lien de confirmation, et délai de purge des inscriptions non confirmées. */
export const CONFIRM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Texte français (référence juridique). La version anglaise vit dans `src/i18n/en.ts` ; sa version enregistrée porte le suffixe `-en`. */
export const consentText = (gameName?: string): string => fr.newsletter.consent(gameName);

/** Version du texte de consentement réellement affiché (la traduction anglaise est un texte distinct, tracé comme tel). */
export const consentVersion = (lang: Lang = "fr"): string => (lang === "fr" ? CONSENT_TEXT_VERSION : `${CONSENT_TEXT_VERSION}-${lang}`);
