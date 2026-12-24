import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

// PNG 1x1
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const tag = Date.now().toString(36);

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test.describe.configure({ mode: "serial" });

test("l'admin crée puis modifie l'espace presse ; la page publique le reflète (axe et CSP propres)", async ({ page, browser }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (m.text().includes("Content Security Policy")) violations.push(m.text());
  });
  await page.exposeFunction("__cspViolation", (d: string) => violations.push(d));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __cspViolation: (d: string) => void }).__cspViolation(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });

  // État initial : aucun contact saisi (« À compléter » issu du seed), aucun kit.
  await page.goto("/presse");
  await expect(page.getByRole("heading", { level: 1, name: "Presse" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Contact presse" })).toContainText("Pas encore d'adresse de contact");
  await expect(page.getByRole("region", { name: "Kit de presse" })).toContainText("pas encore disponible");

  // L'editor téléverse une image puis édite l'espace presse.
  await login(page, "editor@e2e.test");
  await page.goto("/admin/medias");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Fichier/).setInputFiles({ name: `logo-${tag}.png`, mimeType: "image/png", buffer: PNG });
  await page.getByLabel("Texte alternatif").first().fill(`Logo ${tag}`);
  await page.getByRole("button", { name: "Téléverser" }).click();
  await expect(page.locator("main").getByRole("status").first()).toHaveText("Image téléversée.");

  await page.goto("/admin/presse");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Présentation du studio/).fill(`Présentation ${tag} **studio**`);
  await page.getByLabel(/^Contact presse/).fill(`presse-${tag}@exemple.test`);
  await page.getByLabel("Ascendrya").check();
  await page.getByLabel(new RegExp(`logo-${tag}\\.png`)).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Espace presse enregistré." })).toBeVisible();

  await page.goto("/presse");
  await expect(page.getByText(`Présentation ${tag}`)).toBeVisible();
  await expect(page.getByRole("region", { name: "Contact presse" })).toContainText(`presse-${tag}@exemple.test`);
  const games = page.getByRole("region", { name: "Les jeux" });
  await expect(games.getByRole("link")).toHaveCount(1);
  // Fiche du jeu : son propre site, pas de page sur Kalyos.
  await expect(games.getByRole("link", { name: "Ascendrya" })).toHaveAttribute("href", "https://ascendrya.com/");
  const download = page.getByRole("link", { name: `Télécharger logo-${tag}.png` });
  await expect(download).toBeVisible();
  const img = page.getByRole("img", { name: `Logo ${tag}` });
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
  expect(await download.getAttribute("href")).toMatch(/^\/media\/[a-f0-9]{32}\.png$/);

  // Modification : le kit est vidé, le contact change.
  await page.goto("/admin/presse");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(new RegExp(`logo-${tag}\\.png`)).uncheck();
  await page.getByLabel(/^Contact presse/).fill(`modifié-${tag}`);
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Espace presse enregistré." })).toBeVisible();
  await page.goto("/presse");
  await expect(page.getByRole("region", { name: "Contact presse" })).toContainText(`modifié-${tag}`);
  await expect(page.getByRole("link", { name: `Télécharger logo-${tag}.png` })).toHaveCount(0);

  // Accessibilité et CSP sur la page publique.
  await page.waitForLoadState("networkidle");
  const { violations: axe } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.map((v) => v.id)).toEqual([]);
  expect(violations, "violations CSP sur /presse").toEqual([]);

  // Navigation et pied de page.
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Presse" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Pied de page" }).getByRole("link", { name: "Presse" })).toBeVisible();

  // Anonyme : l'admin presse est protégée.
  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/admin/presse");
  await expect(anon).toHaveURL(/\/admin\/connexion/);
});
