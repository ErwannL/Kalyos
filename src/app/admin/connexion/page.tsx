import { redirect } from "next/navigation";
import { adminMetadata, getAdminT } from "@/i18n/admin-server";
import { getCurrentUser } from "@/lib/auth/guards";
import LoginForm from "./LoginForm";

export const generateMetadata = adminMetadata((t) => t.meta.login);

export default async function ConnexionPage() {
  if (await getCurrentUser()) redirect("/admin");
  const { lang, t } = await getAdminT();
  return (
    <section className="admin-card">
      <h1>{t.login.title}</h1>
      <LoginForm lang={lang} />
    </section>
  );
}
