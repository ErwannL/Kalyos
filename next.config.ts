import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Copie figée de @manga/series-memory : chargée par Node (non bundlée), car elle lit sa migration SQL via import.meta.url.
  serverExternalPackages: ["@manga/series-memory", "@node-rs/argon2", "@libsql/client"],
  // Téléversements d'images (5 Mo) via Server Action : la limite par défaut (1 Mo) est trop basse.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
