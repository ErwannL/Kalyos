import { CONFIRM_TTL_MS } from "./consent";

/** URL publique du site pour les liens des e-mails (jamais déduite d'un en-tête de requête). */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.SITE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

export const confirmUrl = (base: string, token: string) => `${base}/abonnement/confirmer?token=${encodeURIComponent(token)}`;
export const unsubscribeUrl = (base: string, token: string) => `${base}/abonnement/desinscrire?token=${encodeURIComponent(token)}`;

/** Point d'entrée POST « un clic » (RFC 8058) pour les clients de messagerie. */
export const oneClickUnsubscribeUrl = (base: string, token: string) => `${base}/api/abonnement/desinscrire?token=${encodeURIComponent(token)}`;

export function confirmationEmail(opts: { base: string; confirmToken: string; unsubscribeToken: string; gameName?: string }) {
  const days = Math.round(CONFIRM_TTL_MS / 86_400_000);
  const objet = opts.gameName ? `votre préinscription à « ${opts.gameName} »` : "votre inscription à la newsletter de Kalyos";
  return {
    headers: {
      "List-Unsubscribe": `<${oneClickUnsubscribeUrl(opts.base, opts.unsubscribeToken)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    subject: opts.gameName ? `Confirmez votre préinscription à ${opts.gameName}` : "Confirmez votre inscription à la newsletter Kalyos",
    text: [
      "Bonjour,",
      "",
      `Quelqu'un (vous, nous l'espérons) a demandé ${objet}. Pour confirmer, ouvrez ce lien (valable ${days} jours) :`,
      confirmUrl(opts.base, opts.confirmToken),
      "",
      "Sans confirmation, votre adresse sera supprimée automatiquement. Si ce n'est pas vous, ignorez ce message.",
      "",
      "Se désinscrire à tout moment, en un clic (supprime votre adresse de nos fichiers) :",
      unsubscribeUrl(opts.base, opts.unsubscribeToken),
      "",
      `Politique de confidentialité : ${opts.base}/confidentialite`,
      "",
      "L'équipe Kalyos",
    ].join("\n"),
  };
}
