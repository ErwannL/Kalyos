import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@node-rs/argon2", "@libsql/client"],
  // Téléversements d'images (5 Mo) via Server Action : la limite par défaut (1 Mo) est trop basse.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
