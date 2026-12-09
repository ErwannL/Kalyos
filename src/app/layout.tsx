import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import PageTransitions from "@/components/PageTransitions";
import LanguageSuggestion from "@/components/LanguageSuggestion";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { isFrOnlyPath, isLegalPath, localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { suggestLanguage } from "@/i18n/negotiate";
import { getLang, getLangCookie, getRequestPath, getT } from "@/i18n/server";
import { siteUrl } from "@/lib/subscriptions/emails";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getT();
  const path = await getRequestPath();
  const base = {
    metadataBase: new URL(siteUrl()),
    title: { default: "Kalyos", template: "%s | Kalyos" },
    description: t.meta.siteDescription,
  } satisfies Metadata;
  // Admin : la langue vient de la préférence de l'utilisateur, pas de l'URL (pas de hreflang ni de canonical).
  if (isFrOnlyPath(path)) return base;
  // Textes légaux : français seulement. `/en/...` affiche l'original avec un avis ; la version de référence est la française.
  if (isLegalPath(path)) {
    return { ...base, alternates: { canonical: localizePath("fr", path), languages: { fr: path, "x-default": path } } };
  }
  return {
    ...base,
    alternates: {
      canonical: localizePath(lang, path),
      languages: { fr: localizePath("fr", path), en: localizePath("en", path), "x-default": localizePath("fr", path) },
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Rendu dynamique obligatoire : le nonce de la CSP (src/proxy.ts) est propre à chaque requête.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const lang = await getLang();
  const t = getDictionary(lang);
  const path = await getRequestPath();
  // Suggestion seulement (jamais de redirection) : choix mémorisé, sinon Accept-Language à la première visite.
  const suggested = isFrOnlyPath(path)
    ? null
    : suggestLanguage({ current: lang, cookie: await getLangCookie(), acceptLanguage: (await headers()).get("accept-language") });
  const tSuggested = suggested ? getDictionary(suggested).language : null;
  return (
    <html lang={lang}>
      <body>
        <a className="skip-link" href="#contenu">
          {t.common.skipLink}
        </a>
        <SiteHeader />
        {suggested && tSuggested ? (
          <LanguageSuggestion
            current={lang}
            suggested={suggested}
            path={path}
            texts={{
              region: tSuggested.suggestionRegion,
              text: tSuggested.suggestionText,
              switchTo: tSuggested.suggestionSwitch,
              dismiss: tSuggested.suggestionDismiss,
            }}
          />
        ) : null}
        <main id="contenu" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
        <PageTransitions />
      </body>
    </html>
  );
}
