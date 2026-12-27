// Rangement en dossiers depuis l'admin. Les autres specs tournent en même temps sur la même base : ce parcours ne crée que des
// brouillons et des dossiers vides, qui ne changent rien au site public.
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

async function open(page: Page, path = "/admin/jeux") {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

async function fillGame(page: Page, slug: string, name: string) {
  await open(page, "/admin/jeux/nouveau");
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByLabel(/^Slug/).fill(slug);
  await page.getByLabel("Accroche").fill("Accroche");
  await page.getByLabel("Genre").fill("Test");
}

const HOME_FULL = "L'accueil a déjà 6 éléments. Créez un dossier pour faire de la place.";
const tag = Date.now().toString(36);
const rowNames = (page: Page) => page.getByRole("row").getByRole("rowheader").allTextContents();

test("accueil plein : publier un septième jeu est refusé, depuis le formulaire comme depuis la liste", async ({ page }) => {
  const name = `Brouillon ${tag}`;
  await login(page, "owner@e2e.test");
  await open(page);
  await expect(page.getByText("Accueil 6 / 6")).toBeVisible();
  await expect(page.getByRole("row", { name: /Jeux de voitures/ })).toContainText(/\d \/ 6/);
  const names = await rowNames(page);
  expect(names.indexOf("NORDLYS")).toBeGreaterThan(names.indexOf("Jeux de voitures"));

  await fillGame(page, `brouillon-${tag}`, name);
  await page.getByLabel("Publié").check();
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText(HOME_FULL);
  await expect(page.getByLabel("Nom", { exact: true })).toHaveValue(name); // saisie conservée

  await page.getByLabel("Publié").uncheck();
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await page.getByRole("button", { name: `Publier ${name}` }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) }).getByRole("alert")).toHaveText(HOME_FULL);
  await expect(page.getByRole("button", { name: `Publier ${name}` })).toBeVisible();

  await page.getByRole("button", { name: `Supprimer ${name}` }).click();
  await page.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
});

test("créer, renommer, déplacer, remplir puis supprimer un dossier", async ({ page }) => {
  const first = `Dossier ${tag}`;
  const second = `Rangement ${tag}`;
  const game = `Caché ${tag}`;
  await login(page, "owner@e2e.test");
  await open(page);
  for (const name of [first, second]) {
    await page.getByLabel("Nom du nouveau dossier").fill(name);
    await page.getByRole("button", { name: "Créer le dossier" }).click();
    await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("0 / 6");
    await expect(page.getByLabel("Nom du nouveau dossier")).toHaveValue("");
  }

  // Monter : le second passe devant le premier.
  const before = (name: string, other: string) => expect.poll(async () => (await rowNames(page)).indexOf(name) < (await rowNames(page)).indexOf(other)).toBe(true);
  await before(first, second);
  await page.getByRole("button", { name: `Monter ${second}` }).click();
  await before(second, first);

  // Renommer et changer de parent.
  await page.getByRole("link", { name: `Éditer ${second}` }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom du dossier").fill(`${second} bis`);
  await page.getByLabel("Rangé dans").selectOption({ label: first });
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);

  // Le parent ne peut plus être rangé dans son sous-dossier : il n'est pas proposé.
  await open(page);
  await page.getByRole("link", { name: `Éditer ${first}` }).click();
  await expect(page.getByLabel("Rangé dans").locator("option", { hasText: `${second} bis` })).toHaveCount(0);

  // Un brouillon rangé dans le sous-dossier : ni l'un ni l'autre ne peut être supprimé.
  await fillGame(page, `cache-${tag}`, game);
  await page.getByLabel("Dossier").selectOption({ label: `${first} / ${second} bis` });
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await expect(page.getByRole("button", { name: `Supprimer ${first}` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Supprimer ${second} bis` })).toHaveCount(0);

  for (const name of [game, `${second} bis`, first]) {
    await page.getByRole("button", { name: `Supprimer ${name}` }).click();
    await page.getByRole("button", { name: "Confirmer la suppression" }).click();
    await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
  }
});
