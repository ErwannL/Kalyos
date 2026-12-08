import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { confirmSubscription } from "@/lib/subscriptions/service";
import { isTokenShaped } from "@/lib/subscriptions/tokens";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirmation d'inscription", robots: { index: false, follow: false } };

const MESSAGES = {
  confirmed: ["Inscription confirmée", "Merci, votre adresse est confirmée. Chaque e-mail contient un lien pour vous désinscrire à tout moment."],
  already: ["Déjà confirmée", "Cette inscription était déjà confirmée."],
  expired: ["Lien expiré", "Ce lien de confirmation a expiré (7 jours) et l'adresse a été supprimée. Vous pouvez vous réinscrire depuis le site."],
  invalid: ["Lien invalide", "Ce lien de confirmation n'est pas valide. Vous pouvez vous réinscrire depuis le site."],
} as const;

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const result = isTokenShaped(token) ? await confirmSubscription(getDb(), token) : "invalid";
  const [title, text] = MESSAGES[result];
  return (
    <section className="section">
      <h1>{title}</h1>
      <p className="prose" role="status">
        {text}
      </p>
      <p>
        <Link href="/">Retour à l&apos;accueil</Link>
      </p>
    </section>
  );
}
