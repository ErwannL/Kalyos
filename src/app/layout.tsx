import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kalyos", template: "%s | Kalyos" },
  description: "Kalyos, le studio de jeux vidéo d'Erwann, Ti Pierre et Akan.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Rendu dynamique obligatoire : le nonce de la CSP (src/proxy.ts) est propre à chaque requête.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="fr">
      <body>
        <a className="skip-link" href="#contenu">
          Aller au contenu principal
        </a>
        <SiteHeader />
        <main id="contenu" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
