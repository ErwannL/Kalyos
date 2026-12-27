import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

// PNG 1x1
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function createGame(page: Page, slug: string, name: string, externalUrl?: string) {
  await page.goto("/admin/jeux/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByLabel(/^Slug/).fill(slug);
  await page.getByLabel("Accroche").fill(`Accroche de ${name}`);
  await page.getByLabel("Description").fill("## Détails\n\nUne **description** <script>window.__xss=1</script>");
  await page.getByLabel("Genre").fill("Aventure");
  if (externalUrl) await page.getByLabel(/^Lien externe/).fill(externalUrl);
  await page.getByLabel("Dossier").selectOption({ label: "Jeux de voitures" }); // l'accueil est plein
  await page.getByLabel("Publié").check();
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
}

test.describe.configure({ mode: "serial" });

const tag = Date.now().toString(36);

test("un editor crée un jeu : visible dans la liste et dans son dossier, sa fiche mène à son site", async ({ page, request }) => {
  const slug = `e2e-jeu-${tag}`;
  const site = `https://${slug}.exemple.test/`;
  await login(page, "editor@e2e.test");
  await createGame(page, slug, `Jeu E2E ${tag}`, site);

  for (const path of ["/jeux", "/?render=lite&dossier=jeux-de-voitures"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: new RegExp(`Jeu E2E ${tag}`) })).toHaveAttribute("href", `/jeux/${slug}`);
  }
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await page.goto(`/jeux/${slug}`);
  // Jeu non décrit et pas encore sorti : son adresse n'est présentée que comme son site. La description est échappée.
  await expect(page.getByRole("link", { name: "Voir le site du jeu" })).toHaveAttribute("href", site);
  await expect(page.getByRole("heading", { level: 2, name: "Détails" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

  // Dépublier : le jeu disparaît de la vitrine, l'adresse de sa fiche renvoie à la liste.
  await page.goto("/admin/jeux");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `Dépublier Jeu E2E ${tag}` }).click();
  await expect(page.getByRole("button", { name: `Publier Jeu E2E ${tag}` })).toBeVisible();
  await page.goto("/jeux");
  await expect(page.getByText(`Jeu E2E ${tag}`)).toHaveCount(0);
  expect((await request.get(`/jeux/${slug}`, { maxRedirects: 0 })).headers()["location"]).toBe("/jeux");
});

test("un editor ne peut pas supprimer, un owner le peut (avec confirmation)", async ({ page, browser, request }) => {
  const slug = `e2e-suppr-${tag}`;
  const name = `A supprimer ${tag}`;
  await login(page, "editor@e2e.test");
  await createGame(page, slug, name);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toBeVisible();
  await expect(page.getByRole("button", { name: /Supprimer/ })).toHaveCount(0);

  const ownerPage = await (await browser.newContext()).newPage();
  await login(ownerPage, "owner@e2e.test");
  await ownerPage.goto("/admin/jeux");
  await ownerPage.waitForLoadState("networkidle");
  await ownerPage.getByRole("button", { name: `Supprimer ${name}` }).click();
  await ownerPage.getByRole("button", { name: "Annuler" }).click(); // annulation : rien n'est supprimé
  await expect(ownerPage.getByRole("row", { name: new RegExp(name) })).toBeVisible();
  await ownerPage.getByRole("button", { name: `Supprimer ${name}` }).click();
  await ownerPage.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(ownerPage.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
  const res = await request.get(`/jeux/${slug}`, { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers()["location"]).toBe("/jeux");
});

test("l'édition d'une page est reflétée sur /studio", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await page.goto("/admin/pages");
  await page.getByRole("link", { name: "Éditer Le studio" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Contenu").fill(`Texte du studio modifié ${tag}.\n\n## Équipe renouvelée`);
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page).toHaveURL(/\/admin\/pages$/);
  await page.goto("/studio");
  await expect(page.getByText(`Texte du studio modifié ${tag}.`)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Équipe renouvelée" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(`Texte du studio modifié ${tag}.`)).toBeVisible();
});

test("création d'une page publiée, accessible à son adresse", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await page.goto("/admin/pages/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Titre").fill(`Page ${tag}`);
  await page.getByLabel(/^Slug/).fill(`page-${tag}`);
  await page.getByLabel("Contenu").fill("Bonjour le monde");
  await page.getByLabel("Publiée").check();
  await page.getByRole("button", { name: "Créer la page" }).click();
  await expect(page).toHaveURL(/\/admin\/pages$/);
  await page.goto(`/page-${tag}`);
  await expect(page.getByRole("heading", { level: 1, name: `Page ${tag}` })).toBeVisible();
});

test("upload d'une image puis affichage via /media/…, SVG refusé", async ({ page, request }) => {
  await login(page, "editor@e2e.test");
  await page.goto("/admin/medias");
  await page.waitForLoadState("networkidle");

  await page.getByLabel(/^Fichier/).setInputFiles({
    name: "faux.png",
    mimeType: "image/png",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
  });
  await page.getByLabel("Texte alternatif").first().fill("Faux");
  await page.getByRole("button", { name: "Téléverser" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Type de fichier refusé");

  await page.getByLabel(/^Fichier/).setInputFiles({ name: "pixel.png", mimeType: "image/png", buffer: PNG });
  await page.getByLabel("Texte alternatif").first().fill(`Pixel ${tag}`);
  await page.getByRole("button", { name: "Téléverser" }).click();
  await expect(page.locator("main").getByRole("status").first()).toHaveText("Image téléversée.");

  const img = page.getByRole("img", { name: `Pixel ${tag}` });
  await expect(img).toBeVisible();
  const src = await img.getAttribute("src");
  expect(src).toMatch(/^\/media\/[a-f0-9]{32}\.png$/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);

  const res = await request.get(src!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["cache-control"]).toContain("max-age=31536000");
  expect((await request.get("/media/../../package.json")).status()).toBe(404);
  expect((await request.get(`/media/${"0".repeat(32)}.png`)).status()).toBe(404);
});
