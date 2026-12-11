import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

const tag = Date.now().toString(36);
const slug = `hist-${tag}`;
const title = `Page historique ${tag}`;

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test("sans session, /admin/historique redirige vers la connexion", async ({ page }) => {
  await page.goto("/admin/historique");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
});

test("un owner modifie une page : l'historique montre l'auteur et l'avant → après, filtrable", async ({ page }) => {
  await login(page, "owner@e2e.test");
  await page.goto("/admin/pages/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Titre").fill(title);
  await page.getByLabel(/^Slug/).fill(slug);
  await page.getByLabel("Contenu").fill("Texte avant");
  await page.getByRole("button", { name: "Créer la page" }).click();
  await expect(page).toHaveURL(/\/admin\/pages$/);

  await page.getByRole("link", { name: `Éditer ${title}` }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Contenu").fill("Texte après");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page).toHaveURL(/\/admin\/pages$/);

  await page.goto(`/admin/historique?q=${slug}`);
  const table = page.getByTestId("history-table");
  const update = table.getByRole("row", { name: /Modification/ }).filter({ hasText: slug });
  await expect(update).toContainText("Olivia Owner");
  await expect(update).toContainText("Page");
  await expect(update).toContainText("Texte avant → Texte après");
  // La création n'affiche que l'après.
  const creation = table.getByRole("row", { name: /Création/ }).filter({ hasText: slug });
  await expect(creation).toContainText("Texte avant");
  await expect(creation).not.toContainText("→");

  // Filtres : type de ressource et auteur.
  await page.goto("/admin/historique");
  const form = page.getByTestId("history-filters");
  await form.getByLabel("Type de ressource").selectOption("page");
  await form.getByLabel("Auteur").selectOption({ label: "Olivia Owner" });
  await form.getByLabel("Nom de la ressource").fill(slug);
  await form.getByRole("button", { name: "Filtrer" }).click();
  await expect(page).toHaveURL(/ressource=page/);
  await expect(table.getByRole("row").filter({ hasText: slug })).toHaveCount(2);

  await page.goto("/admin/historique?ressource=game&q=" + slug);
  await expect(table).toContainText("Aucune modification pour ces filtres.");
  await page.goto("/admin/historique?ressource=nimporte&du=pas-une-date&page=abc");
  await expect(page.getByRole("heading", { level: 1, name: "Historique des modifications" })).toBeVisible();
});

test("un editor peut ouvrir l'historique depuis le tableau de bord", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await page.getByRole("link", { name: "Historique des modifications" }).click();
  await expect(page).toHaveURL(/\/admin\/historique$/);
  await expect(page.getByTestId("history-table")).toBeVisible();
});
