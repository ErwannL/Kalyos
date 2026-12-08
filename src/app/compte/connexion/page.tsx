import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentPlayer } from "@/lib/players/guards";
import { loginAction } from "../actions";
import AuthForm from "../AuthForm";

export const metadata: Metadata = { title: "Connexion au compte Kalyos", robots: { index: false, follow: false } };

export default async function ConnexionPage({ searchParams }: { searchParams: Promise<{ supprime?: string }> }) {
  if (await getCurrentPlayer()) redirect("/compte");
  const { supprime } = await searchParams;
  return (
    <section className="admin-card">
      <h1>Connexion</h1>
      {supprime && (
        <p role="status">Votre compte et toutes les données associées ont été supprimés.</p>
      )}
      <AuthForm mode="login" action={loginAction} />
      <p>
        Pas encore de compte ? <Link href="/compte/inscription">Créer un compte</Link>
      </p>
    </section>
  );
}
