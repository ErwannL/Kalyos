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

test("journal : l'affichage en clair et l'export CSV de l'owner sont consignés, l'editor n'a pas accès", async ({ page, browser }) => {
  await login(page, "owner@e2e.test");
  // La base e2e est partagée et les specs tournent en parallèle : filtre propre à ce test (page 2, français) pour la
  // consultation, et comparaison avant/après pour l'export (la spec newsletter exporte aussi).
  const rows = page.getByTestId("audit-table").locator("tbody tr");
  const mine = (action: string, cible: string) => rows.filter({ hasText: "Olivia Owner" }).filter({ hasText: action }).filter({ hasText: cible });
  await page.goto("/admin/journal");
  const viewsBefore = await mine("Affichage en clair", "page : 2, langue : fr").count();
  const exportsBefore = await mine("Export CSV", "Abonnés confirmés").count();
  const listBefore = await mine("Affichage en clair", "Liste des abonnés").count();

  await page.goto("/admin/ascendrya?lang=fr&page=2");
  await expect(page.getByText("Page 2 / 2")).toBeVisible();
  await expect(page.getByRole("cell", { name: "filler56@exemple.fr" })).toBeVisible();
  const res = await page.request.get("/admin/abonnements/export");
  expect(res.status()).toBe(200);
  // Audit 258 : la liste des abonnés affichée en clair est journalisée comme l'export.
  await page.goto("/admin/abonnements");
  await expect(page.getByTestId("sub-list")).toBeVisible();

  await page.goto("/admin");
  await page.getByRole("link", { name: "Journal des consultations" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Journal des consultations" })).toBeVisible();
  await expect(mine("Affichage en clair", "page : 2, langue : fr")).toHaveCount(viewsBefore + 1);
  await expect(mine("Affichage en clair", "page : 2, langue : fr").first()).toContainText("Préinscriptions Ascendrya");
  expect(await mine("Export CSV", "Abonnés confirmés").count()).toBeGreaterThan(exportsBefore);
  expect(await mine("Affichage en clair", "Liste des abonnés").count()).toBeGreaterThan(listBefore);
  await expect(page.getByTestId("audit-table")).not.toContainText("@");

  const ctx = await browser.newContext();
  const ed = await ctx.newPage();
  await login(ed, "editor@e2e.test");
  // L'affichage masqué de l'editor ne crée aucune entrée ; le journal lui est refusé.
  await ed.goto("/admin/ascendrya");
  await expect(ed.getByRole("cell", { name: "j***@exemple.fr" })).toBeVisible();
  const denied = await ed.goto("/admin/journal");
  expect(denied?.status()).toBe(403);
  await expect(ed.getByText("Edgar Editor")).toHaveCount(0);
  await ctx.close();
});
