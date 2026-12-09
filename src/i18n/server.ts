import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth/guards";
import { LANG_COOKIE, LANG_HEADER, PATH_HEADER, DEFAULT_LANG, isLang, type Lang } from "./config";
import { getDictionary, type Dictionary } from "./index";

/**
 * Langue de l'admin : préférence `users.locale` de l'utilisateur connecté ; sans session (page de connexion), le cookie
 * fonctionnel `kalyos_lang` s'il existe, sinon le français. Pas de préfixe /en/admin.
 */
const getAdminLang = cache(async (): Promise<Lang> => {
  const user = await getCurrentUser();
  if (user) return isLang(user.locale) ? user.locale : DEFAULT_LANG;
  const cookie = await getLangCookie();
  return isLang(cookie) ? cookie : DEFAULT_LANG;
});

/**
 * Langue de la requête, posée par le proxy (`/en/...` donne « en »). Repli sûr : français. Sous `/admin`, c'est la préférence
 * de l'utilisateur staff (le proxy ne préfixe jamais l'admin).
 */
export async function getLang(): Promise<Lang> {
  const h = await headers();
  const path = h.get(PATH_HEADER) ?? "/";
  if (path === "/admin" || path.startsWith("/admin/")) return getAdminLang();
  const value = h.get(LANG_HEADER);
  return isLang(value) ? value : DEFAULT_LANG;
}

export async function getT(): Promise<{ lang: Lang; t: Dictionary }> {
  const lang = await getLang();
  return { lang, t: getDictionary(lang) };
}

/** Chemin de la requête sans préfixe de langue (posé par le proxy), ou « / ». */
export async function getRequestPath(): Promise<string> {
  return (await headers()).get(PATH_HEADER) ?? "/";
}

export async function getLangCookie(): Promise<string | null> {
  return (await cookies()).get(LANG_COOKIE)?.value ?? null;
}
