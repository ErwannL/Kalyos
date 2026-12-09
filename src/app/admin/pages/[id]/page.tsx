import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { getPageById } from "@/lib/content/pages";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import PageForm from "../PageForm";

export const generateMetadata = adminMetadata((t) => t.meta.editPage);

export default async function EditPagePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const { id } = await params;
  const page = await getPageById(getDb(), id);
  if (!page) notFound();
  return (
    <section className="admin-card">
      <h1>{t.pages.editTitle(page.title)}</h1>
      <p>
        <Link href="/admin/pages">{t.pages.backToPages}</Link>
      </p>
      <PageForm page={page} lang={user.locale} />
    </section>
  );
}
