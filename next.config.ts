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
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  reactStrictMode: true,
  // Copie figée de @manga/series-memory : chargée par Node (non bundlée), car elle lit sa migration SQL via import.meta.url.
  serverExternalPackages: ["@manga/series-memory", "@node-rs/argon2", "@libsql/client"],
  // Téléversements d'images (5 Mo) via Server Action : la limite par défaut (1 Mo) est trop basse.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
