import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "./playwright.config";

// Config dédiée à la démo de l'assistant IA (vidéo et captures). Calquée sur playwright.demo.config.ts : faux serveur
// Ascendrya, base migrée et seedée, compte propriétaire de test. L'assistant répond avec le modèle FACTICE
// (AGENT_MODEL_DRIVER=fake) : aucun appel à l'API Anthropic, aucune clé. Ports, base et dossiers distincts des autres
// configs (e2e : 3100/3199, démo du site : 3101/3198) pour ne jamais se marcher dessus.
const localChromium = "/opt/pw-browsers/chromium";
const PORT = 3105;
const ASCENDRYA_PORT = 3195;
const DB = "file:./data/assistant-demo.db";
const UPLOADS = "data/assistant-demo-uploads";
const CRASH = "data/assistant-demo-crash";
const seed = (email: string, name: string, role: string) =>
  `ADMIN_PASSWORD=${E2E_PASSWORD} npm run admin:create -- --email ${email} --name "${name}" --role ${role}`;
const prepare = [
  `rm -rf data/assistant-demo.db data/assistant-demo.db-* ${UPLOADS} ${CRASH}`,
  "npm run db:migrate",
  "npm run db:seed",
  seed("owner@e2e.test", "Olivia Owner", "owner"),
].join(" && ");
// En CI, le workflow construit déjà l'application : DEMO_SKIP_BUILD=1 évite de la reconstruire.
const build = process.env.DEMO_SKIP_BUILD === "1" ? "" : "npm run build && ";

export default defineConfig({
  testDir: "./demo/assistant",
  testMatch: "assistant.demo.ts",
  // Les vidéos (une par scène) et les captures sont dans demo/out/assistant (ignoré par git).
  outputDir: "demo/out/assistant/test-results",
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
        GITHUB_API_URL: "http://127.0.0.1:9", // jamais le vrai api.github.com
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
