import Link from "next/link";

export default function Forbidden() {
  return (
    <section className="admin-card">
      <h1>Accès refusé</h1>
      <p>Votre rôle ne permet pas d&apos;accéder à cette page.</p>
      <Link href="/admin">Retour au tableau de bord</Link>
    </section>
  );
}
