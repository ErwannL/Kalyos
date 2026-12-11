import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

// Compte dédié (github@e2e.test) : profil et accord modifiés ici, les autres specs tournent en parallèle.
async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function setGithub(page: Page, value: string) {
  await page.goto("/admin/utilisateurs");
  await page.waitForLoadState("networkidle");
  const row = page.getByRole("row").filter({ hasText: "github@e2e.test" });
  await row.locator('[data-tour="studio-github"]').fill(value);
  await row.getByRole("button", { name: "Enregistrer" }).click();
  return row;
}

test("profil GitHub d'un membre : vérification, accord du membre, affichage sur /studio", async ({ page, browser }) => {
  await login(page, "owner@e2e.test");

  // Profil inexistant : refusé.
  let row = await setGithub(page, "nobody-e2e");
  await expect(row.getByRole("alert")).toContainText("introuvable");

  // Organisation : refusée.
  row = await setGithub(page, "kalyos-org");
  await expect(row.getByRole("alert")).toContainText("pas un profil personnel");

  // URL saisie, casse canonique de GitHub.
  row = await setGithub(page, "https://github.com/erwannl");
  await expect(row.getByRole("status")).toContainText("enregistré");
  await page.reload();
  const saved = page.getByRole("row").filter({ hasText: "github@e2e.test" });
  await expect(saved.getByRole("link", { name: "ErwannL" })).toBeVisible();
  await expect(saved).toContainText("Non affiché");

  // Pas d'accord du membre : pas de lien sur /studio.
  await page.goto("/studio");
  await expect(page.locator('a[href="https://github.com/ErwannL"]')).toHaveCount(0);

  // Le membre donne son accord.
  const member = await browser.newContext();
  const mp = await member.newPage();
  await login(mp, "github@e2e.test");
  await mp.waitForLoadState("networkidle");
  await mp.getByLabel("Afficher mon GitHub sur la page studio").check();
  await mp.getByRole("button", { name: "Enregistrer" }).click();
  await expect(mp.getByRole("status").filter({ hasText: "Préférence enregistrée" })).toBeVisible();

  await page.goto("/studio");
  const link = page.getByRole("link", { name: "Profil GitHub de Gaël GitHub" });
  await expect(link).toHaveAttribute("href", "https://github.com/ErwannL");
  await expect(page.getByRole("heading", { name: "L'équipe sur GitHub" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  // L'owner change de profil : l'accord retombe, le lien disparaît.
  await setGithub(page, "octocat-e2e");
  await expect(page.getByRole("row").filter({ hasText: "github@e2e.test" }).getByRole("status")).toContainText("enregistré");
  await page.goto("/studio");
  await expect(page.locator('a[href^="https://github.com/"]')).toHaveCount(0);

  // Pages admin sans violation axe.
  await page.goto("/admin/utilisateurs");
  const admin = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(admin.violations.map((v) => v.id)).toEqual([]);
  await member.close();
});
