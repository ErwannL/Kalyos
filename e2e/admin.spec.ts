import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

async function login(page: Page, email: string, password = E2E_PASSWORD, expectSuccess = true) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  if (expectSuccess) await expect(page).toHaveURL(/\/admin$/);
}

test("sans session, /admin redirige vers la connexion", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
  await page.goto("/admin/utilisateurs");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
});

test("mauvais mot de passe : erreur affichée", async ({ page }) => {
  await login(page, "mauvais@e2e.test", "mauvais-mot-de-passe", false);
  await expect(page.locator("main").getByRole("alert")).toContainText("Identifiants incorrects");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
});

test("bon mot de passe : tableau de bord, cookie sécurisé, puis déconnexion", async ({ page, context }) => {
  await login(page, "owner@e2e.test");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Bonjour Olivia Owner" })).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === "kalyos_session");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/admin\/connexion$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
});

test("le owner voit la liste des utilisateurs et crée un compte", async ({ page }) => {
  await login(page, "owner@e2e.test");
  await page.goto("/admin/utilisateurs");
  await expect(page.getByRole("heading", { level: 1, name: "Utilisateurs" })).toBeVisible();
  await page.getByLabel("Nom").fill("Nouveau");
  await page.getByLabel("Adresse e-mail").fill("nouveau@e2e.test");
  await page.getByLabel(/Mot de passe/).fill("court");
  await page.getByRole("button", { name: "Créer le compte" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("12 caractères");
  // React réinitialise le formulaire après l'action : tout resaisir.
  await page.getByLabel("Nom").fill("Nouveau");
  await page.getByLabel("Adresse e-mail").fill("nouveau@e2e.test");
  await page.getByLabel(/Mot de passe/).fill("un-mot-de-passe-assez-long");
  await page.getByRole("button", { name: "Créer le compte" }).click();
  await expect(page.locator("main").getByRole("status")).toHaveText("Compte créé.");
  await expect(page.getByRole("cell", { name: "nouveau@e2e.test" })).toBeVisible();
});

test("un editor est refusé sur /admin/utilisateurs", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await expect(page).toHaveURL(/\/admin$/);
  const res = await page.goto("/admin/utilisateurs");
  expect(res?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "Accès refusé" })).toBeVisible();
});
