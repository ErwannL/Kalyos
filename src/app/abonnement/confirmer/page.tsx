import type { Metadata } from "next";
import Link from "next/link";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { isTokenShaped } from "@/lib/subscriptions/tokens";
import { confirmAction } from "../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.meta.confirmTitle, robots: { index: false, follow: false } };
}

type Params = { token?: string | string[]; fait?: string | string[] };

// L'affichage du lien (GET) ne modifie rien : un préchargement par un scanner de mails ne confirme pas. Le bouton poste.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { token, fait } = await searchParams;
  const { lang, t } = await getT();
  const s = t.subscription;
  const messages = {
    confirmed: [s.confirmedTitle, s.confirmedText],
    already: [s.alreadyTitle, s.alreadyText],
    expired: [s.expiredTitle, s.expiredText],
    invalid: [s.invalidTitle, s.invalidText],
  } as const;
  const back = (
    <p>
      <Link href={localizePath(lang, "/")}>{t.common.backHome}</Link>
    </p>
  );
  if (typeof fait === "string" && fait in messages) {
    const [title, text] = messages[fait as keyof typeof messages];
    return (
      <section className="section">
        <h1>{title}</h1>
        <p className="prose" role="status">{text}</p>
        {back}
      </section>
    );
  }
  if (!isTokenShaped(token)) {
    const [title, text] = messages.invalid;
    return (
      <section className="section">
        <h1>{title}</h1>
        <p className="prose" role="status">{text}</p>
        {back}
      </section>
    );
  }
  return (
    <section className="section">
      <h1>{s.confirmTitle}</h1>
      <p className="prose">{s.confirmIntro}</p>
      <form action={confirmAction}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="btn btn-primary">{s.confirmButton}</button>
      </form>
    </section>
  );
}
