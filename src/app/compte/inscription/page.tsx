import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentPlayer } from "@/lib/players/guards";
import { registerAction } from "../actions";
import AuthForm from "../AuthForm";

export const metadata: Metadata = { title: "Créer un compte Kalyos", robots: { index: false, follow: false } };

export default async function InscriptionPage() {
  if (await getCurrentPlayer()) redirect("/compte");
  return (
    <section className="admin-card">
      <h1>Créer un compte Kalyos</h1>
      <p>Un seul compte pour tous les jeux du studio.</p>
      <AuthForm mode="register" action={registerAction} />
      <p>
        Déjà un compte ? <Link href="/compte/connexion">Se connecter</Link>
      </p>
    </section>
  );
}
