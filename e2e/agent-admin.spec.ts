import { expect, test } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

test("sans session, /admin/agent redirige vers la connexion", async ({ page }) => {
  await page.goto("/admin/agent");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
});

test("un editor ouvre l'agent admin", async ({ page }) => {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill("editor@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/agent");
  await expect(page.locator('[data-tour="admin-agent"]')).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Agent Kalyos admin" })).toBeVisible();
});
