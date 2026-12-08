import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { listUsers } from "@/lib/auth/users";
import CreateUserForm from "./CreateUserForm";

export const metadata: Metadata = { title: "Utilisateurs", robots: { index: false, follow: false } };

export default async function UtilisateursPage() {
  await requireRole("owner");
  const all = await listUsers(getDb());
  return (
    <section className="admin-card">
      <h1>Utilisateurs</h1>
      <p>
        <Link href="/admin">Retour au tableau de bord</Link>
      </p>
      <table>
        <caption className="sr-only">Comptes de l&apos;admin</caption>
        <thead>
          <tr>
            <th scope="col">Nom</th>
            <th scope="col">E-mail</th>
            <th scope="col">Rôle</th>
          </tr>
        </thead>
        <tbody>
          {all.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{u.role === "owner" ? "Propriétaire" : "Éditeur"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <CreateUserForm />
    </section>
  );
}
