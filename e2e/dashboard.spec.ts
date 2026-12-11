import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";
import { sampleCrashArchive } from "../src/lib/crash/test-archive";

const PASSWORD = "mot-de-passe-joueur-e2e";
const tag = Date.now().toString(36);
const slug = `e2e-dash-${tag}`;
const name = `Jeu Dash ${tag}`;

async function adminLogin(page: Page, email = "owner@e2e.test") {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const num = async (page: Page, id: string) => Number(await page.getByTestId(id).textContent());

test("sans session, /admin redirige vers la connexion", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
});

test("tableau de bord : blocs, chiffres reflétant joueur et crash créés via l'API, tableaux de données", async ({ page, browser, request }) => {
  await adminLogin(page);
  await expect(page.getByRole("heading", { name: "Bonjour Olivia Owner" })).toBeVisible();
  for (const l of ["Jeux", "Pages", "Médias", "Crashs", "Ascendrya"]) await expect(page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: l, exact: true })).toBeVisible();
  await expect(page.getByTestId("block-players")).toBeVisible();
  await expect(page.getByTestId("block-crashes")).toBeVisible();
  await expect(page.getByTestId("block-releases")).toBeVisible();
  await expect(page.getByTestId("block-prereg")).toBeVisible();
  await expect(page.getByTestId("prereg-total")).toHaveText("60"); // faux serveur Ascendrya
  await expect(page.getByTestId("prereg-7d")).toHaveText("3");
  await expect(page.getByTestId("updated-at")).toContainText("UTC");
  const before = await num(page, "active-1d");

  // Un joueur s'inscrit (formulaire web), puis se connecte à l'API et l'utilise.
  const email = `dash-${tag}@e2e.test`;
  const ctx = await browser.newContext();
  const pp = await ctx.newPage();
  await pp.goto("/compte/inscription");
  await pp.getByLabel("Adresse e-mail", { exact: true }).fill(email);
  await pp.getByLabel("Pseudo", { exact: true }).fill(`Dash_${Math.random().toString(36).slice(2, 10)}`);
  await pp.getByLabel("Mot de passe (12 caractères minimum)").fill(PASSWORD);
  await pp.getByLabel(/politique de confidentialité/).check();
  await pp.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(pp).toHaveURL(/\/compte$/);
  await ctx.close();
  const login = await request.post("/api/v1/auth/login", { data: { email, password: PASSWORD, game: "ascendrya" } });
  expect(login.status()).toBe(200);
  const auth = { Authorization: `Bearer ${(await login.json()).access_token}` };
  expect((await request.get("/api/v1/me", { headers: auth })).status()).toBe(200);

  // Un jeu, sa clé d'ingestion, deux crashs de versions différentes (même groupe).
  await page.goto("/admin/jeux/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByLabel(/^Slug/).fill(slug);
  await page.getByLabel("Accroche").fill("Accroche");
  await page.getByLabel("Genre").fill("Aventure");
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await page.getByRole("link", { name: `Éditer ${name}` }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Générer la clé" }).click();
  const key = (await page.getByTestId("ingest-key").textContent())!.trim();
  const q = `AppID=kalyos&UploadType=crashreports&UserID=anon&key=${key}`;
  const url = `/api/crash/unreal/${slug}`;
  expect((await request.post(`${url}?${q}&AppVersion=9.1.0`, { data: sampleCrashArchive({ guid: `dash-${tag}-1` }) })).status()).toBe(200);
  expect((await request.post(`${url}?${q}&AppVersion=9.2.0`, { data: sampleCrashArchive({ guid: `dash-${tag}-2` }) })).status()).toBe(200);

  // Tableau de bord actualisé : le joueur est compté.
  await page.goto("/admin");
  expect(await num(page, "active-1d")).toBeGreaterThanOrEqual(before + 1);
  expect(await num(page, "active-30d")).toBeGreaterThanOrEqual(await num(page, "active-1d"));

  // Filtre par jeu : crashs exacts, préinscriptions sans objet.
  await page.locator("select[name=jeu]").selectOption({ label: name });
  await page.getByRole("button", { name: "Actualiser" }).click();
  await expect(page).toHaveURL(new RegExp(`jeu=${slug}`));
  await expect(page.getByTestId("prereg-state")).toContainText("Sans objet");
  const chart = page.getByTestId("chart-crashes");
  await expect(chart.getByRole("img")).toHaveAttribute("aria-label", /9\.1\.0 : 1, 9\.2\.0 : 1/);
  await chart.getByText(/Données du graphique/).click();
  const table = page.getByTestId("chart-crashes-table");
  await expect(table.getByRole("row", { name: /9\.1\.0 1/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /9\.2\.0 1/ })).toBeVisible();
  await expect(page.getByTestId("top-crashes").getByRole("row").filter({ hasText: name })).toContainText("2");

  // Graphique des joueurs : image accessible et tableau de 30 jours.
  await page.goto("/admin");
  const players = page.getByTestId("chart-players");
  await expect(players.getByRole("img")).toHaveAttribute("aria-label", /Nouveaux joueurs, total \d+/);
  await players.getByText(/Données du graphique/).click();
  const today = new Date().toISOString().slice(0, 10);
  await expect(page.getByTestId("chart-players-table").getByRole("row", { name: new RegExp(today) })).toBeVisible();
  await expect(page.getByTestId("chart-players-table").getByRole("row")).toHaveCount(31);
});

test("avis de l'assistant : un visiteur juge une réponse « pas utile », le propriétaire voit le détail, l'éditeur seulement les compteurs", async ({ page, browser }) => {
  test.setTimeout(90_000);
  // D'autres specs écrivent des avis dans la même base, en parallèle : aucun compte exact, aucun état vide n'est affirmé.
  const question = `Question avis ${tag} ${Math.random().toString(36).slice(2, 8)} ?`;

  // 1. Le visiteur ouvre l'assistant, pose sa question, clique « Pas utile ».
  await page.goto("/");
  await page.locator(".agent-launcher").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const input = page.locator(".agent-input");
  await expect(input).toBeFocused();
  await input.fill(question);
  await input.press("Enter");
  const answer = page.locator(".agent-msg-assistant").first();
  await expect(answer.locator("[role='group'] button").first()).toBeVisible(); // réponse terminée et enregistrée
  const vote = page.waitForResponse((r) => r.url().endsWith("/api/agent/user/feedback") && r.request().method() === "POST");
  await answer.locator(".agent-feedback button").nth(1).click();
  expect((await vote).status()).toBeLessThan(300);
  await expect(answer.locator(".agent-feedback button").nth(1)).toHaveAttribute("aria-pressed", "true");

  // 2. Le propriétaire voit les compteurs et sa question dans le tableau des réponses « pas utiles ».
  await page.context().clearCookies();
  await adminLogin(page);
  const block = page.getByTestId("block-agent-feedback");
  await expect(block.getByRole("heading", { name: "Assistant : avis sur les réponses" })).toBeVisible();
  expect(await num(page, "agent-feedback-down")).toBeGreaterThanOrEqual(1);
  await expect(block.getByTestId("agent-feedback-recent").getByRole("cell", { name: question })).toBeVisible();
  await expect(block.getByTestId("agent-feedback-top")).toBeVisible();
  await expect(block.getByTestId("agent-feedback-owner-only")).toHaveCount(0);

  // 3. L'éditeur voit les compteurs, mais ni tableau ni texte de la question.
  const editorCtx = await browser.newContext();
  const editor = await editorCtx.newPage();
  await adminLogin(editor, "editor@e2e.test");
  const eBlock = editor.getByTestId("block-agent-feedback");
  await expect(eBlock.getByRole("heading", { name: "Assistant : avis sur les réponses" })).toBeVisible();
  expect(await num(editor, "agent-feedback-down")).toBeGreaterThanOrEqual(1);
  await expect(eBlock.getByTestId("agent-feedback-rate")).toBeVisible();
  await expect(eBlock.getByTestId("agent-feedback-recent")).toHaveCount(0);
  await expect(eBlock.getByTestId("agent-feedback-top")).toHaveCount(0);
  await expect(eBlock.getByTestId("agent-feedback-owner-only")).toHaveText("Le détail des questions et des réponses est réservé au propriétaire.");
  await expect(editor.getByText(question)).toHaveCount(0);
  expect(await editor.content()).not.toContain(question);
  await editorCtx.close();
});
