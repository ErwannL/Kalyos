import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test("sans session, /admin/ascendrya redirige vers la connexion", async ({ page }) => {
  await page.goto("/admin/ascendrya");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
});

test("owner : chiffres clés et e-mails en clair", async ({ page }) => {
  await login(page, "owner@e2e.test");
  await page.getByRole("link", { name: "Ascendrya" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ascendrya" })).toBeVisible();
  await expect(page.getByTestId("stat-total")).toHaveText("60");
  await expect(page.getByTestId("stat-7d")).toHaveText("3");
  await expect(page.getByRole("cell", { name: "jean.dupont@exemple.fr" })).toBeVisible();
  await expect(page.getByText("Page 1 / 2")).toBeVisible();
  await page.getByRole("link", { name: "Page suivante" }).click();
  await expect(page.getByText("Page 2 / 2")).toBeVisible();
  await expect(page.getByRole("cell", { name: "filler56@exemple.fr" })).toBeVisible();
});

test("editor : e-mails masqués", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await page.goto("/admin/ascendrya");
  await expect(page.getByRole("cell", { name: "j***@exemple.fr" })).toBeVisible();
  await expect(page.getByText("jean.dupont@exemple.fr")).toHaveCount(0);
  await expect(page.getByText("alice.smith@example.com")).toHaveCount(0);
});

test("filtre par langue", async ({ page }) => {
  await login(page, "owner@e2e.test");
  await page.goto("/admin/ascendrya");
  await page.getByRole("navigation", { name: "Filtre de langue" }).getByRole("link", { name: "Anglais" }).click();
  await expect(page).toHaveURL(/lang=en/);
  await expect(page.getByRole("cell", { name: "alice.smith@example.com" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "jean.dupont@exemple.fr" })).toHaveCount(0);
  await expect(page.getByText("(1 résultat)")).toBeVisible();
});
