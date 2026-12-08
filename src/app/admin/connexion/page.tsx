import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guards";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Connexion", robots: { index: false, follow: false } };

export default async function ConnexionPage() {
  if (await getCurrentUser()) redirect("/admin");
  return (
    <section className="admin-card">
      <h1>Connexion à l&apos;admin</h1>
      <LoginForm />
    </section>
  );
}
