import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "./playwright.config";

// Démo filmée du chapitre 3 (onboarding) : une vidéo par parcours. Même infrastructure que la démo principale
// (faux Ascendrya, base migrée et seedée, mailer en mémoire), sur ses propres ports et sa propre base.
// Aucun appel externe réel. Lancement : `npx playwright test -c playwright.onboarding-demo.config.ts`.
const localChromium = "/opt/pw-browsers/chromium";
const PORT = 3102;
const ASCENDRYA_PORT = 3196;
const DB = "file:./data/demo-onboarding.db";
const UPLOADS = "data/demo-onboarding-uploads";
const CRASH = "data/demo-onboarding-crash";
const prepare = [
  `rm -rf data/demo-onboarding.db data/demo-onboarding.db-* ${UPLOADS} ${CRASH}`,
  "npm run db:migrate",
  "npm run db:seed",
  `ADMIN_PASSWORD=${E2E_PASSWORD} npm run admin:create -- --email owner@e2e.test --name "Olivia Owner" --role owner`,
].join(" && ");
const build = process.env.DEMO_SKIP_BUILD === "1" ? "" : "npm run build && ";

export default defineConfig({
  testDir: "./demo/onboarding",
  testMatch: "*.demo.ts",
  projects: [
    { name: "bureau", testMatch: "onboarding.demo.ts" },
    {
      name: "mobile",
      testMatch: "mobile.demo.ts",
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, video: { mode: "on", size: { width: 390, height: 844 } } },
    },
  ],
  outputDir: "demo/onboarding/out/test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 300_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    video: { mode: "on", size: { width: 1280, height: 720 } },
    launchOptions: { slowMo: 120, ...(existsSync(localChromium) ? { executablePath: localChromium } : {}) },
  },
  webServer: [
    {
      command: "node e2e/fake-ascendrya.mjs",
      env: { FAKE_ASCENDRYA_PORT: String(ASCENDRYA_PORT) },
      url: `http://localhost:${ASCENDRYA_PORT}/api/admin/stats`,
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 2000 },
    },
    {
      command: `${prepare} && ${build}npx next start -p ${PORT}`,
      env: {
        DATABASE_URL: DB,
        MAILER: "memory",
        E2E_TEST_ROUTES: "1",
        LOCALIZE_TRANSLATOR: "fake",
        // Agent utilisateur en modèle factice (aucun appel à l'API) : le widget, et donc l'étape « assistant », sont présents.
        AGENT_MODEL_DRIVER: "fake",
        SITE_URL: `http://localhost:${PORT}`,
        UPLOAD_DIR: UPLOADS,
        CRASH_UPLOAD_DIR: CRASH,
        GITHUB_WEBHOOK_SECRET: E2E_WEBHOOK_SECRET,
        GITHUB_API_URL: "http://127.0.0.1:9", // jamais le vrai api.github.com
        ASCENDRYA_API_URL: `http://localhost:${ASCENDRYA_PORT}`,
        ASCENDRYA_ADMIN_USERNAME: "kalyos-e2e",
        ASCENDRYA_ADMIN_PASSWORD: "fake-ascendrya-password",
        // Lien d'invitation fictif, pour montrer la case « Rejoindre le Discord » de la checklist.
        DISCORD_INVITE_URL: "https://discord.gg/kalyos-demo",
      },
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
