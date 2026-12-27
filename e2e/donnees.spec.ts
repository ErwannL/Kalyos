import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

const PASSWORD = "mot-de-passe-joueur-e2e";
const unique = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Crée un compte joueur par le formulaire web, puis renvoie son e-mail et son pseudo (unique, préfixé par `prefix`). */
async function registerPlayer(browser: Browser, prefix: string) {
  const displayName = `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  const email = `${unique("donnees")}@e2e.test`;
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/compte/inscription");
  await page.getByLabel("Adresse e-mail", { exact: true }).fill(email);
  await page.getByLabel("Pseudo", { exact: true }).fill(displayName);
  await page.getByLabel("Mot de passe (12 caractères minimum)").fill(PASSWORD);
  await page.getByLabel(/politique de confidentialité/).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/compte$/);
  await ctx.close();
  return { email, displayName };
}

async function apiLogin(request: APIRequestContext, email: string, game = "ascendrya") {
  const res = await request.post("/api/v1/auth/login", { data: { email, password: PASSWORD, game } });
  expect(res.status()).toBe(200);
  return { Authorization: `Bearer ${(await res.json()).access_token}` };
}

async function adminLogin(page: Page) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill("owner@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test("sauvegardes cloud : PUT, GET, mauvaise version -> 409, 413, DELETE", async ({ browser, request }) => {
  const { email } = await registerPlayer(browser, "Saves");
  const auth = await apiLogin(request, email);
  const url = "/api/v1/games/ascendrya/saves";

  expect((await request.get(`${url}/0`, { headers: auth })).status()).toBe(404);

  const put = await request.put(`${url}/0`, { headers: auth, data: { data: { niveau: 3, or: 120 }, version: 0 } });
  expect(put.status()).toBe(200);
  const saved = await put.json();
  expect(saved).toMatchObject({ slot: 0, version: 1, data: { niveau: 3, or: 120 } });
  expect(saved.checksum).toMatch(/^[0-9a-f]{64}$/);

  const got = await request.get(`${url}/0`, { headers: auth });
  expect(await got.json()).toMatchObject({ version: 1, checksum: saved.checksum, data: { niveau: 3, or: 120 } });

  const list = await (await request.get(url, { headers: auth })).json();
  expect(list.saves).toHaveLength(1);
  expect(list.saves[0]).not.toHaveProperty("data");

  // Mauvaise version : 409 avec la version du serveur, rien d'écrasé.
  const stale = await request.put(`${url}/0`, { headers: auth, data: { data: { niveau: 99 }, version: 0 } });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toMatchObject({ error: { code: "conflict", server_version: 1 } });
  const ok = await request.put(`${url}/0`, { headers: auth, data: { data: { niveau: 4 }, version: 1 } });
  expect((await ok.json()).version).toBe(2);
  expect((await (await request.get(`${url}/0`, { headers: auth })).json()).data).toEqual({ niveau: 4 });

  // Plus d'1 Mo : 413.
  const big = await request.put(`${url}/1`, { headers: auth, data: { data: "x".repeat(1024 * 1024 + 10), version: 0 } });
  expect(big.status()).toBe(413);
  expect((await big.json()).error.code).toBe("payload_too_large");

  expect((await request.delete(`${url}/0`, { headers: auth })).status()).toBe(204);
  expect((await request.get(`${url}/0`, { headers: auth })).status()).toBe(404);
});

test("le jeton d'un autre jeu est refusé (403 forbidden_game), sans jeton 401", async ({ browser, request }) => {
  const { email } = await registerPlayer(browser, "AutreJeu");
  const other = await apiLogin(request, email, "lumiraw");
  for (const path of ["saves", "achievements", "leaderboards/x"]) {
    const res = await request.get(`/api/v1/games/ascendrya/${path}`, { headers: other });
    expect(res.status()).toBe(403);
    expect((await res.json()).error.code).toBe("forbidden_game");
  }
  expect((await request.get("/api/v1/games/ascendrya/saves")).status()).toBe(401);
});

test("admin crée succès et classement ; le joueur débloque, envoie un score ; le top 10 est lisible par l'API", async ({
  browser,
  page,
  request,
}) => {
  const achKey = unique("e2e-ach");
  const secretKey = unique("e2e-secret");
  const boardKey = unique("e2e-board");
  const boardName = `Classement ${boardKey}`;

  // --- Admin : création via l'interface ---
  await adminLogin(page);
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: "Éditer Ascendrya" }).click();
  await page.getByRole("link", { name: "Succès", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Succès de Ascendrya" })).toBeVisible();

  await page.getByLabel(/^Clé/).fill(achKey);
  await page.getByLabel("Nom", { exact: true }).fill("Premier pas");
  await page.getByLabel("Description", { exact: true }).fill("Faire un pas.");
  await page.getByRole("button", { name: "Créer le succès" }).click();
  await expect(page.getByRole("status")).toHaveText("Succès enregistré.");

  await page.getByLabel(/^Clé/).fill(secretKey);
  await page.getByLabel("Nom", { exact: true }).fill("Le grand secret");
  await page.getByLabel("Description", { exact: true }).fill("Texte secret.");
  await page.getByLabel(/Succès caché/).check();
  await page.getByRole("button", { name: "Créer le succès" }).click();
  await expect(page.getByRole("cell", { name: "Le grand secret", exact: true })).toBeVisible();

  // Clé invalide : erreur affichée.
  await page.getByLabel(/^Clé/).fill("Pas Valide");
  await page.getByLabel("Nom", { exact: true }).fill("X");
  await page.getByRole("button", { name: "Créer le succès" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Clé invalide");

  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: "Éditer Ascendrya" }).click();
  await page.getByRole("link", { name: "Classements", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Classements de Ascendrya" })).toBeVisible();
  await page.getByLabel(/^Clé/).fill(boardKey);
  await page.getByLabel("Nom", { exact: true }).fill(boardName);
  await page.getByLabel(/^Ordre/).selectOption("desc");
  await page.getByRole("button", { name: "Créer le classement" }).click();
  await expect(page.getByRole("cell", { name: boardName, exact: true })).toBeVisible();

  // --- Joueur : API ---
  const { email, displayName: champion } = await registerPlayer(browser, "Champion");
  const auth = await apiLogin(request, email);
  const base = "/api/v1/games/ascendrya";

  const before = (await (await request.get(`${base}/achievements`, { headers: auth })).json()).achievements;
  expect(before.find((a: { key: string }) => a.key === secretKey)).toEqual({
    key: secretKey,
    hidden: true,
    name: null,
    description: null,
    unlocked: false,
    unlocked_at: null,
  });
  expect(before.find((a: { key: string }) => a.key === achKey)).toMatchObject({ name: "Premier pas", unlocked: false });

  const unlock = await request.post(`${base}/achievements/${secretKey}/unlock`, { headers: auth });
  expect(unlock.status()).toBe(200);
  const first = await unlock.json();
  expect(first.newly_unlocked).toBe(true);
  const again = await (await request.post(`${base}/achievements/${secretKey}/unlock`, { headers: auth })).json();
  expect(again).toMatchObject({ newly_unlocked: false, unlocked_at: first.unlocked_at });
  expect((await request.post(`${base}/achievements/inconnu/unlock`, { headers: auth })).status()).toBe(404);
  const after = (await (await request.get(`${base}/achievements`, { headers: auth })).json()).achievements;
  expect(after.find((a: { key: string }) => a.key === secretKey)).toMatchObject({ name: "Le grand secret", unlocked: true });

  const score = await request.post(`${base}/leaderboards/${boardKey}/scores`, { headers: auth, data: { score: 4242 } });
  expect(score.status()).toBe(200);
  expect(await score.json()).toMatchObject({ best: 4242, improved: true, rank: 1 });
  const worse = await request.post(`${base}/leaderboards/${boardKey}/scores`, { headers: auth, data: { score: 10 } });
  expect(await worse.json()).toMatchObject({ best: 4242, improved: false });

  const board = await (await request.get(`${base}/leaderboards/${boardKey}?limit=5&around_me=true`, { headers: auth })).json();
  expect(board.me).toEqual({ rank: 1, score: 4242 });
  expect(board.entries[0]).toMatchObject({ rank: 1, display_name: champion, score: 4242, is_me: true });

  // Classement public, par l'API comme sur la fiche : le pseudo et le score, jamais l'e-mail.
  expect(JSON.stringify(board)).not.toContain(email);
  await page.goto("/jeux/ascendrya");
  const table = page.getByRole("table", { name: `Les 10 meilleurs : ${boardName}` });
  await expect(table.getByRole("row", { name: new RegExp(`${champion}.*4242`) })).toBeVisible();
  expect(await page.content()).not.toContain(email);
});
