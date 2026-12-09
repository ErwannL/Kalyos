import { DEFAULT_LANG, localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { CONFIRM_TTL_MS } from "./consent";

/** URL publique du site pour les liens des e-mails (jamais déduite d'un en-tête de requête). */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.SITE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

// Les pages de confirmation et de désinscription existent sous /en : un abonné anglophone y arrive dans sa langue.
export const confirmUrl = (base: string, token: string, lang: Lang = DEFAULT_LANG) =>
  `${base}${localizePath(lang, "/abonnement/confirmer")}?token=${encodeURIComponent(token)}`;
export const unsubscribeUrl = (base: string, token: string, lang: Lang = DEFAULT_LANG) =>
  `${base}${localizePath(lang, "/abonnement/desinscrire")}?token=${encodeURIComponent(token)}`;

/** Point d'entrée POST « un clic » (RFC 8058) pour les clients de messagerie. */
export const oneClickUnsubscribeUrl = (base: string, token: string) => `${base}/api/abonnement/desinscrire?token=${encodeURIComponent(token)}`;

export function confirmationEmail(opts: { base: string; confirmToken: string; unsubscribeToken: string; gameName?: string; lang?: Lang }) {
  const t = getDictionary(opts.lang ?? DEFAULT_LANG).email;
  const days = Math.round(CONFIRM_TTL_MS / 86_400_000);
  const object = opts.gameName ? t.objectGame(opts.gameName) : t.objectNewsletter;
  return {
    // En-têtes indépendants de la langue.
    headers: {
      "List-Unsubscribe": `<${oneClickUnsubscribeUrl(opts.base, opts.unsubscribeToken)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    subject: opts.gameName ? t.confirmSubjectGame(opts.gameName) : t.confirmSubjectNewsletter,
    text: [
      t.greeting,
      "",
      t.confirmIntro(object, days),
      confirmUrl(opts.base, opts.confirmToken, opts.lang),
      "",
      t.confirmOutro,
      "",
      t.unsubscribeIntro,
      unsubscribeUrl(opts.base, opts.unsubscribeToken, opts.lang),
      "",
      `${t.privacy} : ${opts.base}${opts.lang === "en" ? "/en" : ""}/confidentialite`,
      "",
      t.signature,
    ].join("\n"),
  };
}
