import type { NextConfig } from "next";

/** En-têtes de sécurité de toutes les routes. La CSP, avec nonce par requête, est posée par src/proxy.ts (hors routes machine-à-machine). */
export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Build autonome pour le serveur games (GitHub Actions, deploy/games) ; Vercel garde la sortie par défaut.
  ...(process.env.NEXT_OUTPUT === "standalone"
    ? {
        output: "standalone" as const,
        // Lu à l'exécution via import.meta.url (Localize) : à embarquer explicitement.
        outputFileTracingIncludes: { "/**": ["./node_modules/@manga/series-memory/migrations/**"] },
      }
    : {}),
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Bandes-annonces (src/content/game-trailers.ts) : le nom change avec le fichier, le navigateur peut donc le garder.
      { source: "/videos/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  reactStrictMode: true,
  // Copie figée de @manga/series-memory : chargée par Node (non bundlée), car elle lit sa migration SQL via import.meta.url.
  serverExternalPackages: ["@manga/series-memory", "@node-rs/argon2", "@libsql/client"],
  // Téléversements d'images (5 Mo) via Server Action : la limite par défaut (1 Mo) est trop basse.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
