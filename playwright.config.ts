import { createPrivateKey, createPublicKey } from "node:crypto";
import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const localChromium = "/opt/pw-browsers/chromium";
// E2E_PORT : pour lancer les essais de deux copies du dépôt en même temps (les faux serveurs suivent).
const PORT = Number(process.env.E2E_PORT ?? 3100);
const ASCENDRYA_PORT = PORT + 99;
const GITHUB_PORT = PORT + 98;

// Base dédiée aux e2e, recréée à chaque lancement. Mot de passe de test uniquement ici.
export const E2E_PASSWORD = "e2e-password-not-secret";
export const E2E_WEBHOOK_SECRET = "e2e-webhook-secret-not-real";
// Paire Ed25519 de test (graine fixe, sans valeur secrète) : le serveur reçoit la clé publique, le spec signe.
export const E2E_DISCORD_PRIVATE_KEY = createPrivateKey({
  key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.alloc(32, 7)]),
  format: "der",
  type: "pkcs8",
});
const E2E_DISCORD_PUBLIC_KEY = (
  createPublicKey(E2E_DISCORD_PRIVATE_KEY).export({ format: "der", type: "spki" }) as Buffer
)
  .subarray(-32)
  .toString("hex");
const E2E_DB = "file:./data/e2e.db";
const E2E_UPLOADS = "data/e2e-uploads";
const E2E_CRASH = "data/e2e-crash";
const seed = (email: string, name: string, role: string) =>
  `ADMIN_PASSWORD=${E2E_PASSWORD} npm run admin:create -- --email ${email} --name "${name}" --role ${role}`;
const prepare = [
  `rm -rf data/e2e.db data/e2e.db-* ${E2E_UPLOADS} ${E2E_CRASH}`,
  "npm run db:migrate",
  "npm run db:seed",
  seed("owner@e2e.test", "Olivia Owner", "owner"),
  seed("editor@e2e.test", "Edgar Editor", "editor"),
  // Compte dédié au test de langue de l'admin (change de préférence : ne pas partager avec les autres specs, qui tournent en parallèle).
  seed("intl@e2e.test", "Ida Intl", "editor"),
  // Compte dédié au test des profils GitHub des membres (ch2) : son profil et son accord sont modifiés par le test.
  seed("github@e2e.test", "Gaël GitHub", "editor"),
].join(" && ");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: existsSync(localChromium) ? { executablePath: localChromium } : {},
  },
  webServer: [
    {
      // Faux serveur Ascendrya (mêmes routes que l'admin d'idleproject).
      command: "node e2e/fake-ascendrya.mjs",
      env: { FAKE_ASCENDRYA_PORT: String(ASCENDRYA_PORT) },
      url: `http://localhost:${ASCENDRYA_PORT}/api/admin/stats`,
      reuseExistingServer: !process.env.CI,
      gracefulShutdown: { signal: "SIGTERM", timeout: 2000 },
    },
    {
      // Faux serveur de l'API GitHub (GET /users/:login ; d'autres routes /repos/... peuvent s'y ajouter).
      command: "node e2e/fake-github.mjs",
      env: { FAKE_GITHUB_PORT: String(GITHUB_PORT) },
      url: `http://localhost:${GITHUB_PORT}/users/octocat-e2e`,
      reuseExistingServer: !process.env.CI,
      gracefulShutdown: { signal: "SIGTERM", timeout: 2000 },
    },
    {
      command: `${prepare} && npm run build && npx next start -p ${PORT}`,
      env: {
        DATABASE_URL: E2E_DB,
        // Mailer en mémoire + route de test des e-mails : e2e uniquement, jamais en production.
        MAILER: "memory",
        E2E_TEST_ROUTES: "1",
        // Traducteur factice de Localize (aucun appel à l'API Anthropic) : e2e uniquement.
        LOCALIZE_TRANSLATOR: "fake",
        // Modèle factice des agents IA (docs/agents.md) : aucun appel à l'API Anthropic. Accepté hors dev grâce à E2E_TEST_ROUTES.
        AGENT_MODEL_DRIVER: "fake",
        SITE_URL: `http://localhost:${PORT}`,
        UPLOAD_DIR: E2E_UPLOADS,
        CRASH_UPLOAD_DIR: E2E_CRASH,
        GITHUB_WEBHOOK_SECRET: E2E_WEBHOOK_SECRET,
        DISCORD_PUBLIC_KEY: E2E_DISCORD_PUBLIC_KEY,
        GITHUB_API_URL: `http://localhost:${GITHUB_PORT}`,
        // Page d'Akan simulée (e2e/fake-github.mjs) : les essais ne dépendent pas du réseau.
        NORDLYS_PAGE_URL: `http://localhost:${GITHUB_PORT}/nordlys-jeu/`,
        ASCENDRYA_API_URL: `http://localhost:${ASCENDRYA_PORT}`,
        ASCENDRYA_ADMIN_USERNAME: "kalyos-e2e",
        ASCENDRYA_ADMIN_PASSWORD: "fake-ascendrya-password",
      },
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
