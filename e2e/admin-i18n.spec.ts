import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

// Compte dédié (intl@e2e.test) : la préférence de langue est modifiée par le test, les autres specs tournent en parallèle.
const EMAIL = "intl@e2e.test";

async function login(page: Page) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill(EMAIL);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function wcagViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
}

async function setLanguage(page: Page, label: "Français" | "English", button: "Changer de langue" | "Change language") {
  await page.waitForLoadState("networkidle");
  await page.getByTestId("locale-select").selectOption({ label });
  await page.getByRole("button", { name: button }).click();
}

test("un staff passe l'admin en anglais : textes, langue du document, axe sans violation, puis retour au français", async ({ page }) => {
  await login(page);
  // Français par défaut.
  await expect(page.getByRole("heading", { name: "Bonjour Ida Intl" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");

  await setLanguage(page, "English", "Changer de langue");
  await expect(page.getByRole("heading", { level: 1, name: "Hello Ida Intl" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("link", { name: "Games", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Dashboard" })).toBeVisible();
  // Pas de préfixe /en/admin : l'URL ne change pas.
  await expect(page).toHaveURL(/\/admin$/);

  // La préférence est portée par le compte : elle suit la navigation.
  await page.goto("/admin/jeux");
  await expect(page.getByRole("heading", { level: 1, name: "Games" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create a game" })).toBeVisible();
  await expect(page).toHaveTitle(/Games \(admin\)/);
  await page.goto("/admin/jeux/nouveau");
  await expect(page.getByLabel("Tagline")).toBeVisible();
  await page.getByRole("button", { name: "Create the game" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(/required/i);

  // Une page 403 est aussi traduite.
  const res = await page.goto("/admin/utilisateurs");
  expect(res?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();

  // Accessibilité (axe WCAG 2 A/AA) sur les pages d'admin en anglais, graphiques compris.
  const failures: Record<string, unknown> = {};
  for (const path of ["/admin", "/admin/jeux", "/admin/jeux/nouveau", "/admin/pages", "/admin/medias", "/admin/presse", "/admin/crashs", "/admin/abonnements", "/admin/bugs", "/admin/localize", "/admin/ascendrya"]) {
    const r = await page.goto(path, { waitUntil: "load" });
    expect(r?.status(), path).toBeLessThan(400);
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    const v = await wcagViolations(page);
    if (v.length) failures[path] = v;
  }
  expect(failures).toEqual({});
  // Pas de français résiduel dans les titres de page d'admin.
  await page.goto("/admin");
  await expect(page.getByTestId("chart-players")).toContainText("Players per day (30 days)");

  // Le site public reste dans sa propre langue (français à la racine).
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");

  // Retour au français.
  await page.goto("/admin");
  await setLanguage(page, "Français", "Change language");
  await expect(page.getByRole("heading", { level: 1, name: "Bonjour Ida Intl" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});

test("/en/admin renvoie toujours vers /admin (pas de préfixe de langue pour l'admin)", async ({ page }) => {
  await page.goto("/en/admin/connexion");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
  expect(new URL(page.url()).pathname).toBe("/admin/connexion");
});
