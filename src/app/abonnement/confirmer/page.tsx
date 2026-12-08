import type { Metadata } from "next";
import Link from "next/link";
import { isTokenShaped } from "@/lib/subscriptions/tokens";
import { confirmAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirmation d'inscription", robots: { index: false, follow: false } };

const MESSAGES = {
  confirmed: ["Inscription confirmée", "Merci, votre adresse est confirmée. Chaque e-mail contient un lien pour vous désinscrire à tout moment."],
  already: ["Déjà confirmée", "Cette inscription était déjà confirmée."],
  expired: ["Lien expiré", "Ce lien de confirmation a expiré (7 jours) et l'adresse a été supprimée. Vous pouvez vous réinscrire depuis le site."],
  invalid: ["Lien invalide", "Ce lien de confirmation n'est pas valide. Vous pouvez vous réinscrire depuis le site."],
} as const;

type Params = { token?: string | string[]; fait?: string | string[] };

// L'affichage du lien (GET) ne modifie rien : un préchargement par un scanner de mails ne confirme pas. Le bouton poste.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { token, fait } = await searchParams;
  if (typeof fait === "string" && fait in MESSAGES) {
    const [title, text] = MESSAGES[fait as keyof typeof MESSAGES];
    return (
      <section className="section">
        <h1>{title}</h1>
        <p className="prose" role="status">{text}</p>
        <p><Link href="/">Retour à l&apos;accueil</Link></p>
      </section>
    );
  }
  if (!isTokenShaped(token)) {
    const [title, text] = MESSAGES.invalid;
    return (
      <section className="section">
        <h1>{title}</h1>
        <p className="prose" role="status">{text}</p>
        <p><Link href="/">Retour à l&apos;accueil</Link></p>
      </section>
    );
  }
  return (
    <section className="section">
      <h1>Confirmer votre inscription</h1>
      <p className="prose">Cliquez sur le bouton pour confirmer votre adresse e-mail.</p>
      <form action={confirmAction}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="btn btn-primary">Confirmer mon inscription</button>
      </form>
    </section>
  );
}
