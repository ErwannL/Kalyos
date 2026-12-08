import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@node-rs/argon2", "@libsql/client"],
  experimental: { authInterrupts: true },
};

export default nextConfig;
