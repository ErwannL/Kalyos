import "server-only";
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, LANG_HEADER, PATH_HEADER, DEFAULT_LANG, isLang, type Lang } from "./config";
import { getDictionary, type Dictionary } from "./index";

/** Langue de la requête, posée par le proxy (`/en/...` donne « en »). Repli sûr : français. */
export async function getLang(): Promise<Lang> {
  const value = (await headers()).get(LANG_HEADER);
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
