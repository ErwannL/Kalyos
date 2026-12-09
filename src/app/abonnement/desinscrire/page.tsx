import type { Metadata } from "next";
import Link from "next/link";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { isTokenShaped } from "@/lib/subscriptions/tokens";
import { unsubscribeAction } from "../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.meta.unsubscribeTitle, robots: { index: false, follow: false } };
}

type Params = { token?: string | string[]; fait?: string | string[] };

// L'affichage du lien (GET) ne supprime rien : un préchargement ne désinscrit pas. Le bouton poste (un clic sur la page).
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Params> }) {
  const { token, fait } = await searchParams;
  const { lang, t } = await getT();
  const s = t.subscription;
  const links = (
    <p>
      <Link href={localizePath(lang, "/confidentialite")}>{t.common.privacyPolicy}</Link> · <Link href={localizePath(lang, "/")}>{t.common.home}</Link>
    </p>
  );
  if (fait === "ok") {
    return (
      <section className="section">
        <h1>{s.unsubscribedTitle}</h1>
        <p className="prose" role="status">{s.unsubscribedText}</p>
        {links}
      </section>
    );
  }
  if (!isTokenShaped(token)) {
    return (
      <section className="section">
        <h1>{s.unsubscribeInvalidTitle}</h1>
        <p className="prose" role="status">{s.unsubscribeInvalidText}</p>
        {links}
      </section>
    );
  }
  return (
    <section className="section">
      <h1>{s.unsubscribeTitle}</h1>
      <p className="prose">{s.unsubscribeIntro}</p>
      <form action={unsubscribeAction}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="btn btn-primary">{s.unsubscribeButton}</button>
      </form>
    </section>
  );
}
