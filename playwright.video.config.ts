import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "./playwright.config";

// Vidéos « démo » et « pub » : rendu image par image (demo/video/), pas d'enregistrement temps réel.
// VIDEO=demo|pub choisit la vidéo ; chacune a ses ports et sa base pour pouvoir tourner en parallèle.
// Le mode capture (?capture=1) n'existe que grâce à E2E_TEST_ROUTES=1, défini ici et jamais en production.
const which = process.env.VIDEO === "pub" ? "pub" : "demo";
const localChromium = "/opt/pw-browsers/chromium";
const PORT = which === "pub" ? 3112 : 3111;
const ASCENDRYA_PORT = which === "pub" ? 3117 : 3118;
const GITHUB_PORT = which === "pub" ? 3115 : 3116; // faux GitHub : l'audit automatique des releases ne doit jamais joindre api.github.com
const DB = `file:./data/video-${which}.db`;
const UPLOADS = `data/video-${which}-uploads`;
const CRASH = `data/video-${which}-crash`;
const seed = (email: string, name: string, role: string) =>
  `ADMIN_PASSWORD=${E2E_PASSWORD} npm run admin:create -- --email ${email} --name "${name}" --role ${role}`;
const prepare = [
  `rm -rf data/video-${which}.db data/video-${which}.db-* ${UPLOADS} ${CRASH}`,
  "npm run db:migrate",
  "npm run db:seed",
  seed("owner@e2e.test", "Olivia Owner", "owner"),
].join(" && ");
// VIDEO_SKIP_BUILD=1 : l'application est déjà construite (CI, ou deuxième vidéo lancée en parallèle).
const build = process.env.VIDEO_SKIP_BUILD === "1" ? "" : "npm run build && ";

export default defineConfig({
  testDir: "./demo/video",
  testMatch: `${which}.spec.ts`,
  outputDir: `demo/out/video-${which}`,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 3 * 60 * 60 * 1000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: {
      ...(existsSync(localChromium) ? { executablePath: localChromium } : {}),
      // WebGL logiciel : le rendu est lent mais exact, et la vidéo n'en dépend pas (image par image).
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
    },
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
        SITE_URL: `http://localhost:${PORT}`,
        UPLOAD_DIR: UPLOADS,
        CRASH_UPLOAD_DIR: CRASH,
        GITHUB_WEBHOOK_SECRET: E2E_WEBHOOK_SECRET,
        GITHUB_API_URL: `http://localhost:${GITHUB_PORT}`,
        ASCENDRYA_API_URL: `http://localhost:${ASCENDRYA_PORT}`,
        ASCENDRYA_ADMIN_USERNAME: "kalyos-e2e",
        ASCENDRYA_ADMIN_PASSWORD: "fake-ascendrya-password",
      },
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
