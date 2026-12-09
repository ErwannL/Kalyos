import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import PageForm from "../PageForm";

export const generateMetadata = adminMetadata((t) => t.meta.newPage);

export default async function NewPagePage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  return (
    <section className="admin-card">
      <h1>{t.pages.newTitle}</h1>
      <p>
        <Link href="/admin/pages">{t.pages.backToPages}</Link>
      </p>
      <PageForm lang={user.locale} />
    </section>
  );
}
