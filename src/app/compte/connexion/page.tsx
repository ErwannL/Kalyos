import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { getCurrentPlayer } from "@/lib/players/guards";
import { loginAction } from "../actions";
import AuthForm from "../AuthForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.meta.loginTitle, robots: { index: false, follow: false } };
}

export default async function ConnexionPage({ searchParams }: { searchParams: Promise<{ supprime?: string }> }) {
  const { lang, t } = await getT();
  if (await getCurrentPlayer()) redirect(localizePath(lang, "/compte"));
  const { supprime } = await searchParams;
  return (
    <section className="admin-card">
      <h1>{t.auth.loginTitle}</h1>
      {supprime && <p role="status">{t.auth.deletedNotice}</p>}
      <AuthForm mode="login" action={loginAction} lang={lang} minPasswordLength={0} />
      <p>
        {t.auth.noAccountYet} <Link href={localizePath(lang, "/compte/inscription")}>{t.auth.createLink}</Link>
      </p>
    </section>
  );
}
