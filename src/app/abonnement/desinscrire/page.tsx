import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { unsubscribe } from "@/lib/subscriptions/service";
import { isTokenShaped } from "@/lib/subscriptions/tokens";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Désinscription", robots: { index: false, follow: false } };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const valid = isTokenShaped(token);
  if (valid) await unsubscribe(getDb(), token); // un clic : la ligne est supprimée
  return (
    <section className="section">
      <h1>{valid ? "Vous êtes désinscrit(e)" : "Lien invalide"}</h1>
      <p className="prose" role="status">
        {valid
          ? "Votre adresse e-mail a été supprimée de nos fichiers. Vous ne recevrez plus de messages de notre part."
          : "Ce lien de désinscription n'est pas valide. Pour toute demande, voir la politique de confidentialité."}
      </p>
      <p>
        <Link href="/confidentialite">Politique de confidentialité</Link> · <Link href="/">Accueil</Link>
      </p>
    </section>
  );
}
