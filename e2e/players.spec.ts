import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "mot-de-passe-joueur-e2e";
/** Pseudo de connexion unique (3 à 20 caractères : lettres, chiffres, _ ou -). */
const pseudo = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const unique = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.test`;

async function fillRegistration(page: Page, email: string, displayName: string) {
  await page.goto("/compte/inscription");
  await page.getByLabel("Adresse e-mail", { exact: true }).fill(email);
  await page.getByLabel("Pseudo", { exact: true }).fill(displayName);
  await page.getByLabel("Mot de passe (12 caractères minimum)").fill(PASSWORD);
  await page.getByLabel(/politique de confidentialité/).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
}

async function register(page: Page, email: string, displayName: string) {
  await fillRegistration(page, email, displayName);
  await expect(page).toHaveURL(/\/compte$/);
}

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/compte/connexion");
  await page.getByLabel("Adresse e-mail ou pseudo", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

test("la case de consentement n'est pas pré-cochée et le lien de confidentialité est présent", async ({ page }) => {
  await page.goto("/compte/inscription");
  await expect(page.getByLabel(/politique de confidentialité/)).not.toBeChecked();
  await expect(page.getByRole("link", { name: "politique de confidentialité" })).toHaveAttribute("href", "/confidentialite");
  await expect(page.getByRole("link", { name: "Mon compte", exact: true })).toBeVisible();
});

test("sans session, /compte redirige vers la connexion", async ({ page }) => {
  await page.goto("/compte");
  await expect(page).toHaveURL(/\/compte\/connexion$/);
});

test("inscription, déconnexion, connexion, export JSON, suppression, connexion refusée", async ({ page, context }) => {
  const email = unique("joueur");
  const name = pseudo("Joueuse");
  await register(page, email, name);
  await expect(page.getByRole("heading", { name: "Mon compte", exact: true })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === "kalyos_player");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/compte\/connexion$/);
  await page.goto("/compte");
  await expect(page).toHaveURL(/\/compte\/connexion$/);

  await login(page, email);
  await expect(page).toHaveURL(/\/compte$/);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Exporter mes données (JSON)" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("kalyos-mes-donnees.json");
  const data = JSON.parse(readFileSync((await download.path())!, "utf8"));
  expect(data.player).toMatchObject({ email, display_name: name });
  expect(data.player.consent_at).toBeTruthy();
  expect(JSON.stringify(data)).not.toContain("argon2");

  // Mauvais mot de passe : rien n'est supprimé.
  await page.getByLabel("Mot de passe (confirmation)").fill("mauvais-mot-de-passe");
  await page.getByRole("button", { name: "Supprimer définitivement mon compte" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Mot de passe incorrect");

  await page.getByLabel("Mot de passe (confirmation)").fill(PASSWORD);
  await page.getByRole("button", { name: "Supprimer définitivement mon compte" }).click();
  await expect(page).toHaveURL(/\/compte\/connexion\?supprime=1$/);
  await expect(page.getByRole("status")).toContainText("supprimés");

  await login(page, email);
  await expect(page.locator("main").getByRole("alert")).toContainText("Identifiants incorrects");
  await page.goto("/compte");
  await expect(page).toHaveURL(/\/compte\/connexion$/);
});

test("une adresse déjà utilisée (casse différente) est refusée", async ({ page, browser }) => {
  const email = unique("doublon");
  await register(page, email, pseudo("Premier"));
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await fillRegistration(other, email.toUpperCase(), pseudo("Second"));
  await expect(other.locator("main").getByRole("alert")).toContainText("existe déjà");
  await ctx.close();
});

test("API v1 : login, /me, logout, /me 401", async ({ page, request }) => {
  const email = unique("api");
  const name = pseudo("JoueurAPI");
  await register(page, email, name);

  const bad = await request.post("/api/v1/auth/login", { data: { email, password: "mauvais", game: "ascendrya" } });
  expect(bad.status()).toBe(401);
  expect((await bad.json()).error.code).toBe("invalid_credentials");

  const unknownGame = await request.post("/api/v1/auth/login", { data: { email, password: PASSWORD, game: "nexiste-pas" } });
  expect(unknownGame.status()).toBe(400);
  expect((await unknownGame.json()).error.code).toBe("invalid_game");

  const login = await request.post("/api/v1/auth/login", { data: { email, password: PASSWORD, game: "ascendrya" } });
  expect(login.status()).toBe(200);
  const body = await login.json();
  expect(body.access_token).toMatch(/^kly_/);
  expect(body.player).toMatchObject({ username: name, display_name: name });
  const msLeft = new Date(body.expires_at).getTime() - Date.now();
  expect(msLeft).toBeGreaterThan(29 * 24 * 3600 * 1000);
  const auth = { Authorization: `Bearer ${body.access_token}` };

  const me = await request.get("/api/v1/me", { headers: auth });
  expect(me.status()).toBe(200);
  expect(await me.json()).toMatchObject({ player: { id: body.player.id }, game: { slug: "ascendrya" } });

  expect((await request.get("/api/v1/me")).status()).toBe(401);
  expect((await request.get("/api/v1/me", { headers: { Authorization: "Bearer kly_faux" } })).status()).toBe(401);

  // Le jeu lié apparaît dans le compte.
  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: "Ascendrya" })).toBeVisible();

  expect((await request.post("/api/v1/auth/logout", { headers: auth })).status()).toBe(204);
  const after = await request.get("/api/v1/me", { headers: auth });
  expect(after.status()).toBe(401);
  expect(await after.json()).toMatchObject({ error: { code: "unauthorized" } });
});
