import Link from "next/link";
import { getAdminT } from "@/i18n/admin-server";

export default async function Forbidden() {
  const { t } = await getAdminT();
  return (
    <section className="admin-card">
      <h1>{t.forbidden.title}</h1>
      <p>{t.forbidden.text}</p>
      <Link href="/admin">{t.forbidden.back}</Link>
    </section>
  );
}
