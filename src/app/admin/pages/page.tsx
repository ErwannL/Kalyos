import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { listAllPages } from "@/lib/content/pages";
import ConfirmDelete from "../_components/ConfirmDelete";
import { deletePageAction } from "./actions";

export const metadata: Metadata = { title: "Pages (admin)", robots: { index: false, follow: false } };

export default async function AdminPagesPage() {
  const user = await requireUser();
  const pages = await listAllPages(getDb());
  return (
    <section className="admin-card admin-wide">
      <h1>Pages</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
        <Link href="/admin/pages/nouveau">Créer une page</Link>
      </p>
      <table>
        <caption className="sr-only">Pages éditoriales</caption>
        <thead>
          <tr>
            <th scope="col">Titre</th>
            <th scope="col">Adresse</th>
            <th scope="col">Publication</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {pages.map((p) => (
            <tr key={p.id}>
              <th scope="row">{p.title}</th>
              <td>/{p.slug}</td>
              <td>{p.published ? "Publiée" : "Brouillon"}</td>
              <td>
                <div className="admin-actions">
                  <Link href={`/admin/pages/${p.id}`} aria-label={`Éditer ${p.title}`}>
                    Éditer
                  </Link>
                  {canDelete(user.role) && <ConfirmDelete action={deletePageAction} id={p.id} name={p.title} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
