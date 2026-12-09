import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, type Lang } from "./config";

/** Valeur de `document.cookie` pour mémoriser le choix de langue (lisible côté serveur, non HttpOnly : posée par le navigateur). */
export function serializeLangCookie(lang: Lang, secure: boolean): string {
  return `${LANG_COOKIE}=${lang}; Path=/; Max-Age=${LANG_COOKIE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** À appeler depuis un gestionnaire d'événement (clic sur le sélecteur ou le bandeau) uniquement. */
export function rememberLang(lang: Lang): void {
  document.cookie = serializeLangCookie(lang, window.location.protocol === "https:");
}
