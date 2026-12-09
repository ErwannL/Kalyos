/**
 * Configuration i18n (carte 273). Le français est la langue par défaut et reste à la racine (aucun changement d'URL) ;
 * l'anglais vit sous le préfixe `/en`. Le proxy (src/proxy.ts) réécrit `/en/...` vers la route sans préfixe et pose
 * l'en-tête `x-lang` ; les pages lisent la langue via `getLang()` (src/i18n/server.ts).
 */
export const LANGS = ["fr", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "fr";

export const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);

/** En-têtes de requête posés par le proxy. */
export const LANG_HEADER = "x-lang";
export const PATH_HEADER = "x-path";

/** Cookie fonctionnel (préférence de langue choisie par l'utilisateur) : exempté de consentement, aucune donnée personnelle. */
export const LANG_COOKIE = "kalyos_lang";
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const EN_PREFIX = "/en";

/**
 * Pages sans préfixe de langue (admin, API, médias) : `/en/...` y renvoie sans préfixe. L'admin a quand même une version
 * anglaise, choisie par la préférence `users.locale` de l'utilisateur staff (voir `getLang` dans server.ts), pas par l'URL.
 */
const FR_ONLY_PREFIXES = ["/admin", "/api", "/media"];

/** Pages éditoriales juridiques : français seulement. `/en/...` affiche l'original français avec un avis. */
export const LEGAL_SLUGS: readonly string[] = ["mentions-legales", "confidentialite", "cgu", "cgv"];

/** Sépare le préfixe de langue d'un chemin : `/en/jeux` donne `{ lang: "en", path: "/jeux" }`. */
export function splitLang(pathname: string): { lang: Lang; path: string } {
  if (pathname === EN_PREFIX) return { lang: "en", path: "/" };
  if (pathname.startsWith(`${EN_PREFIX}/`)) return { lang: "en", path: pathname.slice(EN_PREFIX.length) || "/" };
  return { lang: DEFAULT_LANG, path: pathname || "/" };
}

/** Ajoute le préfixe de langue à un chemin interne sans préfixe (le français reste inchangé). */
export function localizePath(lang: Lang, path: string): string {
  if (lang === DEFAULT_LANG) return path;
  if (path === "/" || path === "") return EN_PREFIX;
  return `${EN_PREFIX}${path.startsWith("/") ? path : `/${path}`}`;
}

export function isFrOnlyPath(path: string): boolean {
  return FR_ONLY_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

export function isLegalPath(path: string): boolean {
  return LEGAL_SLUGS.includes(path.replace(/^\/+|\/+$/g, ""));
}

/** Locale Intl de chaque langue. */
export const INTL_LOCALE: Record<Lang, string> = { fr: "fr-FR", en: "en-GB" };
