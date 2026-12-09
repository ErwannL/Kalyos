import "server-only";
import type { Metadata } from "next";
import { adminT } from "./admin";
import type { AdminDictionary } from "./admin-fr";
import { getLang } from "./server";

/** Langue et textes de l'admin pour la requête courante (préférence de l'utilisateur staff, voir `getLang`). */
export async function getAdminT() {
  const lang = await getLang();
  return { lang, t: adminT(lang) };
}

/** `generateMetadata` d'une page d'admin : titre dans la langue de l'utilisateur, jamais indexée. */
export const adminMetadata =
  (pick: (t: AdminDictionary) => string) =>
  async (): Promise<Metadata> => ({ title: pick((await getAdminT()).t), robots: { index: false, follow: false } });
