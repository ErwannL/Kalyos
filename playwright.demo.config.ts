import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "./playwright.config";

// Config dédiée à la démo (vidéo + captures). Elle réutilise l'infrastructure e2e : faux serveur Ascendrya,
// base migrée et seedée, comptes de test, mailer en mémoire, traducteur Localize factice. Aucun appel externe réel.
// Ports et fichiers distincts de ceux de `test:e2e` pour ne jamais se marcher dessus.
const localChromium = "/opt/pw-browsers/chromium";
const PORT = 3101;
const ASCENDRYA_PORT = 3198;
const GITHUB_PORT = 3197; // faux GitHub (audit automatique des releases, vérification des profils)
const DB = "file:./data/demo.db";
const UPLOADS = "data/demo-uploads";
const CRASH = "data/demo-crash";
const seed = (email: string, name: string, role: string) =>
  `ADMIN_PASSWORD=${E2E_PASSWORD} npm run admin:create -- --email ${email} --name "${name}" --role ${role}`;
const prepare = [
  `rm -rf data/demo.db data/demo.db-* ${UPLOADS} ${CRASH}`,
  "npm run db:migrate",
  "npm run db:seed",
  seed("owner@e2e.test", "Olivia Owner", "owner"),
  seed("github@e2e.test", "Gaël GitHub", "editor"), // membre de la démo du chapitre 2 (demo/ch2-github.demo.spec.ts)
].join(" && ");
// En CI, le workflow construit déjà l'application : DEMO_SKIP_BUILD=1 évite de la reconstruire.
const build = process.env.DEMO_SKIP_BUILD === "1" ? "" : "npm run build && ";

export default defineConfig({
  testDir: "./demo",
  testMatch: ["demo.spec.ts", "*.demo.spec.ts"],
  testIgnore: "video/**",
  outputDir: "demo/out/test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 300_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    video: { mode: "on", size: { width: 1280, height: 720 } },
    launchOptions: existsSync(localChromium) ? { executablePath: localChromium } : {},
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
      command: "node e2e/fake-github.mjs",
      env: { FAKE_GITHUB_PORT: String(GITHUB_PORT) },
      url: `http://localhost:${GITHUB_PORT}/users/octocat-e2e`,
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
        // Modèle factice de l'assistant (aucun appel à l'API Anthropic) : honoré en production seulement avec E2E_TEST_ROUTES=1.
        AGENT_MODEL_DRIVER: "fake",
        SITE_URL: `http://localhost:${PORT}`,
        UPLOAD_DIR: UPLOADS,
        CRASH_UPLOAD_DIR: CRASH,
        GITHUB_WEBHOOK_SECRET: E2E_WEBHOOK_SECRET,
        GITHUB_API_URL: `http://localhost:${GITHUB_PORT}`, // jamais le vrai api.github.com
        ASCENDRYA_API_URL: `http://localhost:${ASCENDRYA_PORT}`,
        ASCENDRYA_ADMIN_USERNAME: "kalyos-e2e",
        ASCENDRYA_ADMIN_PASSWORD: "fake-ascendrya-password",
      },
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
