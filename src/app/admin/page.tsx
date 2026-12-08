import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { logoutAction } from "./actions";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const user = await requireUser();
  return (
    <section className="admin-card">
      <h1>Bonjour {user.name}</h1>
      <p>
        Rôle : <strong>{user.role === "owner" ? "Propriétaire" : "Éditeur"}</strong>
      </p>
      <ul>
        <li>
          <Link href="/admin/jeux">Jeux</Link>
        </li>
        <li>
          <Link href="/admin/pages">Pages</Link>
        </li>
        <li>
          <Link href="/admin/medias">Médias</Link>
        </li>
        <li>
          <Link href="/admin/crashs">Crashs</Link>
        </li>
        <li>
          <Link href="/admin/ascendrya">Ascendrya</Link>
        </li>
      </ul>
      {user.role === "owner" && (
        <p>
          <Link href="/admin/utilisateurs">Gérer les utilisateurs</Link>
        </p>
      )}
      <form action={logoutAction}>
        <button type="submit">Se déconnecter</button>
      </form>
    </section>
  );
}
