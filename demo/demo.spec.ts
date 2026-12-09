import { createHmac } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../playwright.config";
import fixture from "../src/lib/github/fixtures/release-published.json";
import { sampleCrashArchive } from "../src/lib/crash/test-archive";

// Démo filmée : une seule page, donc une seule vidéo 1280x720 continue. Aucun appel externe réel :
// Ascendrya (faux serveur), GitHub (webhook signé local), Claude (traducteur factice), e-mails (mémoire).
const OUT = "demo/out";
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith(".png")) rmSync(`${OUT}/${f}`); // pas de captures périmées

const tag = Date.now().toString(36);
const PLAYER_PASSWORD = "mot-de-passe-joueur-demo";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const CSV = '﻿Key,SourceString\r\nMenu_Play,"Play, now"\r\nMenu_Gate,"Open the Mana gate {0}"\r\n';

let n = 0;
/** Capture nommée « NN-page-état.png » ; l'ordre numérique suit le parcours. */
async function shot(page: Page, name: string, fullPage = false) {
  await page.waitForTimeout(600); // laisse finir les animations
  n += 1;
  await page.screenshot({ path: `${OUT}/${String(n).padStart(2, "0")}-${name}.png`, fullPage });
}

async function adminLogin(page: Page, capture = false) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  if (capture) await shot(page, "admin-connexion-formulaire");
  await page.getByLabel("Adresse e-mail").fill("owner@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Prépare, hors vidéo : relie Ascendrya à son repo puis envoie une release signée (mock GitHub). */
async function seedChangelog(baseURL: string, browser: import("@playwright/test").Browser) {
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await adminLogin(page);
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: "Éditer Ascendrya" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Repo GitHub/).fill("ErwannL/idleproject");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  const now = new Date().toISOString();
  const body = JSON.stringify({ ...fixture, release: { ...fixture.release, created_at: now, published_at: now } });
  const res = await page.request.post("/api/webhooks/github", {
    data: body,
    headers: {
      "Content-Type": "application/json",
      "X-GitHub-Event": "release",
      "X-Hub-Signature-256": "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex"),
    },
  });
  expect(res.status()).toBe(200);
  await ctx.close();
}

test("démo Kalyos : parcours public puis parcours admin", async ({ page, browser, baseURL, request }) => {
  await seedChangelog(baseURL!, browser);

  // ---------- Parcours public ----------
  await page.goto("/");
  const hero = page.locator("[data-render-mode]");
  await expect(hero).toHaveAttribute("data-render-ready", "true", { timeout: 30_000 });
  const mode = await hero.getAttribute("data-render-mode");
  // 3D si WebGL (et FPS) le permettent ; sinon la version légère est ce que ce poste affiche réellement.
  await shot(page, mode === "3d" ? "accueil-3d" : "accueil-lite-webgl-indisponible");
  await page.mouse.wheel(0, 700);
  await shot(page, `accueil-${mode}-apres-scroll`);

  // Mode dégradé forcé (prefers-reduced-motion) : version 2D légère.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(hero).toHaveAttribute("data-render-ready", "true");
  await expect(hero).toHaveAttribute("data-render-mode", "lite");
  await expect(page.locator("canvas")).toHaveCount(0);
  await shot(page, "accueil-mode-degrade-force");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await page.goto("/studio");
  await expect(page.getByRole("heading", { level: 1, name: "Le studio" })).toBeVisible();
  await shot(page, "studio");

  await page.goto("/jeux/ascendrya");
  await expect(page.getByRole("heading", { level: 2, name: "Changelog" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Mise à jour disponible" })).toBeVisible();
  await shot(page, "jeu-ascendrya-changelog", true);

  // Newsletter : consentement explicite, e-mail de confirmation dans la boîte en mémoire.
  const news = `demo-news-${tag}@e2e.test`;
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("region", { name: "La newsletter du studio" });
  await form.scrollIntoViewIfNeeded();
  await form.getByLabel("Adresse e-mail", { exact: true }).fill(news);
  await form.getByRole("checkbox").check();
  await shot(page, "newsletter-formulaire-rempli");
  await form.getByRole("button", { name: "M'inscrire à la newsletter" }).click();
  await expect(form.getByRole("status")).toContainText("e-mail de confirmation");
  await shot(page, "newsletter-confirmation-envoyee");

  // Compte joueur.
  await page.goto("/compte/inscription");
  await shot(page, "compte-inscription-formulaire");
  await page.getByLabel("Adresse e-mail", { exact: true }).fill(`demo-joueur-${tag}@e2e.test`);
  await page.getByLabel("Pseudo", { exact: true }).fill("Joueuse Démo");
  await page.getByLabel("Mot de passe (12 caractères minimum)").fill(PLAYER_PASSWORD);
  await page.getByLabel(/politique de confidentialité/).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/compte$/);
  await shot(page, "compte-joueur-tableau");

  // ---------- Parcours admin ----------
  await adminLogin(page, true);
  await shot(page, "admin-accueil-apres-connexion");

  await page.goto("/admin/jeux");
  await shot(page, "admin-jeux-liste");
  await page.goto("/admin/jeux/nouveau");
  await page.waitForLoadState("networkidle");
  const slug = `demo-jeu-${tag}`;
  const gameName = `Jeu Démo ${tag}`;
  await page.getByLabel("Nom", { exact: true }).fill(gameName);
  await page.getByLabel(/^Slug/).fill(slug);
  await page.getByLabel("Accroche").fill("Un jeu créé pendant la démo");
  await page.getByLabel("Genre").fill("Aventure");
  await page.getByLabel("Publié").check();
  await shot(page, "admin-jeux-creation");
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await shot(page, "admin-jeux-apres-creation");

  await page.goto("/admin/pages");
  await shot(page, "admin-pages-liste");
  await page.getByRole("link", { name: "Éditer Le studio" }).click();
  await page.waitForLoadState("networkidle");
  await shot(page, "admin-pages-edition");

  await page.goto("/admin/medias");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Fichier/).setInputFiles({ name: "pixel.png", mimeType: "image/png", buffer: PNG });
  await page.getByLabel("Texte alternatif").first().fill(`Pixel démo ${tag}`);
  await page.getByRole("button", { name: "Téléverser" }).click();
  await expect(page.locator("main").getByRole("status").first()).toHaveText("Image téléversée.");
  await shot(page, "admin-medias-apres-televersement");

  await page.goto("/admin/ascendrya");
  await expect(page.getByTestId("stat-total")).toHaveText("60");
  await shot(page, "admin-ascendrya-preinscriptions");

  // Crash : clé d'ingestion du jeu créé, rapport de test, puis page des crashs.
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: `Éditer ${gameName}` }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Générer la clé" }).click();
  const key = (await page.getByTestId("ingest-key").textContent())!.trim();
  const q = "AppID=kalyos&AppVersion=1.0.0&AppEnvironment=Production&UploadType=crashreports&UserID=anon";
  const crash = await request.post(`/api/crash/unreal/${slug}?${q}&key=${key}`, {
    data: sampleCrashArchive({ guid: `UE4CC-Windows-demo-${tag}`, errorMessage: "Access violation (démo)" }),
  });
  expect(crash.status()).toBe(200);
  await page.goto("/admin/crashs");
  await page.getByLabel("Jeu").selectOption({ label: gameName });
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(page.getByTestId("by-version")).toBeVisible();
  await shot(page, "admin-crashs-par-version");
  await page.getByRole("link", { name: /Crash : / }).first().click();
  await expect(page.getByTestId("call-stack")).toBeVisible();
  await shot(page, "admin-crashs-detail");

  await page.goto("/admin");
  await expect(page.getByTestId("block-players")).toBeVisible();
  await expect(page.getByTestId("prereg-total")).toHaveText("60");
  await shot(page, "admin-tableau-de-bord", true);

  // Localize avec le traducteur factice (aucun appel à l'API Anthropic).
  await page.goto("/admin/localize");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom du projet").fill(`Projet démo ${tag}`);
  await page.getByRole("button", { name: "Créer le projet" }).click();
  await expect(page.getByRole("heading", { name: `Projet démo ${tag}` })).toBeVisible();
  await page.setInputFiles("#file", { name: "Game.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await page.getByRole("button", { name: "Importer" }).click();
  await expect(page.getByRole("status")).toContainText("Fichier importé");
  await shot(page, "admin-localize-projet-importe");
  await page.getByRole("link", { name: "Game.csv" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Traduire (IA)" }).click();
  await expect(page.getByRole("group", { name: "Confirmer la traduction IA" })).toBeVisible();
  await shot(page, "admin-localize-confirmation-traduction");
  await page.getByRole("button", { name: "Confirmer la traduction" }).click();
  await expect(page.getByRole("status").filter({ hasText: "traduite(s)" })).toBeVisible();
  await expect(page.getByLabel("État de Menu_Gate")).toHaveValue("traduit-ia");
  await shot(page, "admin-localize-traduction-factice");

  await page.goto("/admin/journal");
  await expect(page.getByRole("heading", { level: 1, name: "Journal des consultations" })).toBeVisible();
  await shot(page, "admin-journal");
});
