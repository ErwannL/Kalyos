import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import AgentMount from "@/components/agent/AgentMount";
import CaptureBridge from "@/components/CaptureBridge";
import { userAssistantEnabled } from "@/lib/agents/user/enabled";
import { captureEnabled } from "@/lib/capture";
import { getGameTree } from "@/lib/content/public";
import { OG_SIZE, buildPreview, previewDescription, previewImagePath } from "@/lib/share/preview";
import PageTransitions from "@/components/PageTransitions";
import LanguageSuggestion from "@/components/LanguageSuggestion";
import Onboarding from "@/components/onboarding/Onboarding";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { isFrOnlyPath, isLegalPath, localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { suggestLanguage } from "@/i18n/negotiate";
import { getLang, getLangCookie, getRequestPath, getT } from "@/i18n/server";
import { siteUrl } from "@/lib/subscriptions/emails";
import { headers } from "next/headers";
import "./globals.css";

// Polices auto-hébergées (paquets @fontsource, sous-ensemble latin) : la CSP n'autorise que font-src 'self'.
// Seule la display (titres) est préchargée ; deux graisses au plus par famille, font-display swap.
const display = localFont({
  src: [{ path: "../../node_modules/@fontsource/fraunces/files/fraunces-latin-900-italic.woff2", weight: "900", style: "italic" }],
  variable: "--font-display",
  display: "swap",
  preload: true,
  fallback: ["Georgia", "Times New Roman", "serif"],
});
const text = localFont({
  src: [{ path: "../../node_modules/@fontsource/fraunces/files/fraunces-latin-400-normal.woff2", weight: "400", style: "normal" }],
  variable: "--font-text",
  display: "swap",
  preload: false,
  fallback: ["Georgia", "Times New Roman", "serif"],
});
const mono = localFont({
  src: [
    { path: "../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
  preload: false,
  fallback: ["ui-monospace", "Menlo", "Consolas", "monospace"],
});

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getT();
  const path = await getRequestPath();
  // Mêmes éléments que l'accueil : la description et l'image suivent le rangement des jeux.
  const preview = buildPreview(await getGameTree(), lang, siteUrl());
  const description = previewDescription(preview);
  const image = { url: previewImagePath(preview), ...OG_SIZE, type: "image/png", alt: t.meta.ogImageAlt(description) };
  const base = {
    metadataBase: new URL(siteUrl()),
    title: { default: "Kalyos", template: "%s | Kalyos" },
    description,
    // Fichiers de public/ (favicon.ico, icon.svg, favicon-32x32.png, apple-touch-icon.png).
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon.svg", type: "image/svg+xml" },
        { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    // Aperçus de liens (Discord, réseaux) : dans le <head> statique, image PNG 1200×630 en URL absolue (metadataBase).
    openGraph: {
      type: "website",
      siteName: "Kalyos",
      title: t.meta.ogTitle,
      description,
      url: localizePath(lang, path),
      locale: lang === "en" ? "en_US" : "fr_FR",
      alternateLocale: lang === "en" ? ["fr_FR"] : ["en_US"],
      images: [image],
    },
    twitter: { card: "summary_large_image", title: t.meta.ogTitle, description, images: [image] },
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
  themeColor: "#0f0e0c",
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
  // Assistant : seulement s'il est mis en ligne (AGENT_USER_ENABLED=1 et une clé d'API) ou si le modèle factice est autorisé
  // (lu à chaque requête). Une clé seule ne suffit pas : Localize lit la même. AgentMount (client) ne rend rien
  // sous /admin et suit les navigations côté client, que ce layout ne voit pas ; l'attribut ne dit « on » qu'au premier rendu public.
  const assistantEnabled = userAssistantEnabled();
  const assistant = assistantEnabled && !path.startsWith("/admin");
  return (
    <html lang={lang} className={`${display.variable} ${text.variable} ${mono.variable}`}>
      <body className={path.startsWith("/admin") ? "area-admin" : undefined} data-assistant={assistant ? "on" : undefined}>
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
        {/* Visite guidée et « Quoi de neuf » (chapitre 3). */}
        <Onboarding />
        {assistantEnabled ? <AgentMount lang={lang} /> : null}
        <CaptureBridge enabled={captureEnabled(process.env)} />
      </body>
    </html>
  );
}
