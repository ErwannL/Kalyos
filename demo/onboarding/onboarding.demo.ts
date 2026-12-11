import { expect, test } from "@playwright/test";
import {
  GAME,
  READ_MS,
  a,
  adminLogin,
  clearShots,
  dialog,
  o,
  PLAYER,
  playerLogin,
  publishRelease,
  say,
  seedReleasedGame,
  shot,
  tag,
  tourOn,
  walk,
} from "./helpers";

/**
 * Démo filmée du chapitre 3 (bureau) : première connexion, connexion après une nouveauté, visite admin.
 * Une vidéo par test. Données de démonstration uniquement (voir helpers.ts et docs/demo/onboarding/DEMO.md).
 */
test.describe.configure({ mode: "serial" });


test("1. Première connexion : la visite guidée générée depuis les données", async ({ page, browser, baseURL }) => {
  clearShots("premiere-connexion", "quoi-de-neuf", "visite-admin");
  await seedReleasedGame(browser, baseURL!);
  await tourOn(page, baseURL!);

  await page.goto("/compte/inscription");
  await say(page, "Première connexion d'un joueur");
  await page.getByLabel("Adresse e-mail", { exact: true }).fill(PLAYER.email);
  await page.getByLabel("Pseudo", { exact: true }).fill(PLAYER.login);
  await page.getByLabel("Mot de passe (12 caractères minimum)").fill(PLAYER.password);
  await page.getByLabel(/politique de confidentialité/).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await expect(dialog(page)).toHaveAttribute("data-step-id", "welcome");
  const finish = await walk(page, "premiere-connexion", {
    welcome: "La visite démarre seule, avec les chiffres réels du studio",
    projects: "Projets lus dans la base : sortis, en construction, prévus",
    [`project-${GAME.slug}`]: "Un jeu sorti est détaillé, avec sa dernière version",
    "project-ascendrya": "Un jeu en construction est annoncé comme tel, avec ce qu'on peut montrer",
    "account-subscriptions": "Le compte : la visite change de page et surligne la section",
    assistant: "L'assistant (agent utilisateur), avec 3 questions tirées des données",
    finish: "Checklist de fin, cochée d'après le compte",
  });
  await finish.click();
  await expect(dialog(page)).toBeHidden();
  await say(page, "Visite terminée : elle reste disponible dans « Aide »");
  await page.getByRole("button", { name: o.ui.help }).click();
  await page.waitForTimeout(READ_MS);
  await shot(page, "premiere-connexion-menu-aide");
  await page.keyboard.press("Escape");
});

test("2. Connexion suivante : « Quoi de neuf » montre seulement la nouveauté", async ({ page, baseURL }) => {
  await tourOn(page, baseURL!);
  await page.goto("/");
  await say(page, "Pendant l'absence du joueur, Lanterne publie la v1.1.0 sur GitHub");
  await publishRelease(page, "v1.1.0", 910002);
  await page.waitForTimeout(READ_MS);

  await say(page, "Le joueur se reconnecte");
  await playerLogin(page);
  await expect(dialog(page)).toHaveAttribute("data-tour-kind", "whats-new");
  await say(page, "Seule la nouvelle version apparaît : rien de déjà vu");
  await expect(dialog(page)).toContainText(o.whatsNew.releaseTitle(GAME.name, "v1.1.0"));
  const finish = await walk(page, "quoi-de-neuf");
  await finish.click();
  await expect(dialog(page)).toBeHidden();

  await say(page, "Connexion d'après : plus rien à montrer");
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await playerLogin(page);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(READ_MS);
  await expect(dialog(page)).toBeHidden();
  await shot(page, "quoi-de-neuf-connexion-suivante-rien");
});

test("3. Visite admin : une fois, au premier accès du staff", async ({ page, browser, baseURL }) => {
  // Hors vidéo : l'owner donne un accès admin à un nouveau membre.
  const ctx = await browser.newContext({ baseURL });
  const owner = await ctx.newPage();
  await adminLogin(owner, "owner@e2e.test");
  await owner.goto("/admin/utilisateurs");
  const email = `akan-${tag}@demo.test`;
  const password = "mot-de-passe-staff-demo";
  await owner.getByLabel(a.common.name).fill("Akan");
  await owner.getByLabel(a.common.emailAddress).fill(email);
  await owner.getByLabel(/Mot de passe/).fill(password);
  await owner.getByRole("button", { name: a.users.create }).click();
  await expect(owner.locator("main").getByRole("status")).toBeVisible();
  await ctx.close();

  await tourOn(page, baseURL!);
  await page.goto("/admin/connexion");
  await say(page, "Premier accès d'un membre du staff à l'admin");
  await adminLogin(page, email, password);
  await expect(dialog(page)).toHaveAttribute("data-tour-kind", "admin");
  const finish = await walk(page, "visite-admin", {
    "admin-welcome": "Visite de l'admin, dans la langue choisie par le membre",
    "admin-games": "Elle passe d'une page à l'autre de l'admin",
    "admin-github": "Liaison GitHub d'un jeu",
    "admin-onboarding-stats": "Mesure de l'onboarding : complétion et étapes abandonnées",
  });
  await finish.click();
  await expect(dialog(page)).toBeHidden();

  await say(page, "Retour sur l'admin : la visite ne revient pas");
  await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  await expect(dialog(page)).toBeHidden();
  await page.getByTestId("block-onboarding").scrollIntoViewIfNeeded();
  await page.waitForTimeout(READ_MS);
  await shot(page, "visite-admin-tableau-de-bord-mesure");
});

test("5. Étape assistant : une question d'exemple ouvre l'assistant prérempli", async ({ page }) => {
  await page.goto("/presse");
  await page.waitForLoadState("networkidle");
  await say(page, "Un visiteur lance la visite depuis « Aide »");
  await page.getByRole("button", { name: o.ui.help }).click();
  await page.getByRole("button", { name: o.ui.startUserTour }).click();
  await expect(dialog(page)).toBeVisible();
  for (let i = 0; i < 15 && (await dialog(page).getAttribute("data-step-id")) !== "assistant"; i++) {
    const id = await dialog(page).getAttribute("data-step-id");
    await page.keyboard.press("ArrowRight");
    await expect(dialog(page)).not.toHaveAttribute("data-step-id", id ?? "");
    await expect(dialog(page)).toHaveAttribute("data-ready", "true");
  }
  await say(page, "Étape assistant : le bouton du widget est surligné");
  await page.waitForTimeout(READ_MS);
  const question = dialog(page).locator(".tour-question").nth(1);
  const text = (await question.textContent()) ?? "";
  await question.click();
  await expect(dialog(page)).toBeHidden();
  const field = page.getByRole("dialog").locator("textarea");
  await expect(field).toHaveValue(text);
  await say(page, "La visite se ferme, l'assistant s'ouvre avec la question, sans l'envoyer");
  await page.waitForTimeout(READ_MS);
  await shot(page, "assistant-question-preremplie");
});

