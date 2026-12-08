import type { Metadata } from "next";
import Link from "next/link";
import { isTokenShaped } from "@/lib/subscriptions/tokens";
import { unsubscribeAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Désinscription", robots: { index: false, follow: false } };

type Params = { token?: string | string[]; fait?: string | string[] };

// L'affichage du lien (GET) ne supprime rien : un préchargement ne désinscrit pas. Le bouton poste (un clic sur la page).
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Params> }) {
  const { token, fait } = await searchParams;
  if (fait === "ok") {
    return (
      <section className="section">
        <h1>Vous êtes désinscrit(e)</h1>
        <p className="prose" role="status">
          Votre adresse e-mail a été supprimée de nos fichiers. Vous ne recevrez plus de messages de notre part.
        </p>
        <p><Link href="/confidentialite">Politique de confidentialité</Link> · <Link href="/">Accueil</Link></p>
      </section>
    );
  }
  if (!isTokenShaped(token)) {
    return (
      <section className="section">
        <h1>Lien invalide</h1>
        <p className="prose" role="status">Ce lien de désinscription n&apos;est pas valide.</p>
        <p><Link href="/confidentialite">Politique de confidentialité</Link> · <Link href="/">Accueil</Link></p>
      </section>
    );
  }
  return (
    <section className="section">
      <h1>Se désinscrire</h1>
      <p className="prose">Cliquez sur le bouton pour supprimer définitivement votre adresse e-mail de nos fichiers.</p>
      <form action={unsubscribeAction}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="btn btn-primary">Me désinscrire</button>
      </form>
    </section>
  );
}
