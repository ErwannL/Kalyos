import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/validation";
import { getCurrentPlayer } from "@/lib/players/guards";
import { registerAction } from "../actions";
import AuthForm from "../AuthForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.meta.registerTitle, robots: { index: false, follow: false } };
}

export default async function InscriptionPage() {
  const { lang, t } = await getT();
  if (await getCurrentPlayer()) redirect(localizePath(lang, "/compte"));
  return (
    <section className="admin-card">
      <h1>{t.auth.registerTitle}</h1>
      <p>{t.auth.registerIntro}</p>
      <AuthForm mode="register" action={registerAction} lang={lang} minPasswordLength={MIN_PASSWORD_LENGTH} />
      <p>
        {t.auth.alreadyAccount} <Link href={localizePath(lang, "/compte/connexion")}>{t.auth.loginLink}</Link>
      </p>
    </section>
  );
}
