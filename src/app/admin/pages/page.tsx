import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { listAllPages } from "@/lib/content/pages";
import ConfirmDelete from "../_components/ConfirmDelete";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { deletePageAction } from "./actions";

export const generateMetadata = adminMetadata((t) => t.meta.pages);

export default async function AdminPagesPage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const p18 = t.pages;
  const pages = await listAllPages(getDb());
  return (
    <section className="admin-card admin-wide">
      <h1>{p18.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
        <Link href="/admin/pages/nouveau">{p18.create}</Link>
      </p>
      <table>
        <caption className="sr-only">{p18.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{p18.heading}</th>
            <th scope="col">{p18.address}</th>
            <th scope="col">{t.games.publication}</th>
            <th scope="col">{t.common.actions}</th>
          </tr>
        </thead>
        <tbody>
          {pages.map((p) => (
            <tr key={p.id}>
              <th scope="row">{p.title}</th>
              <td>/{p.slug}</td>
              <td>{p.published ? t.common.publishedFeminine : t.common.draft}</td>
              <td>
                <div className="admin-actions">
                  <Link href={`/admin/pages/${p.id}`} aria-label={p18.editLabel(p.title)}>
                    {t.common.edit}
                  </Link>
                  {canDelete(user.role) && <ConfirmDelete action={deletePageAction} id={p.id} name={p.title} lang={user.locale} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
