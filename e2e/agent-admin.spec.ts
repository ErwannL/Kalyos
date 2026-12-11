import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

// Agent Kalyos admin avec le modèle factice (AGENT_MODEL_DRIVER=fake) : aucun appel réel à l'API.
test.describe.configure({ mode: "serial" });
const tag = Date.now().toString(36);

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function ask(page: Page, question: string) {
  const answers = page.locator(".agent-msg-assistant");
  const before = await answers.count();
  await page.getByLabel("Votre question").fill(question);
  await page.getByRole("button", { name: "Envoyer" }).click();
  await expect(answers).toHaveCount(before + 1);
  const last = answers.last();
  await expect(last).not.toHaveAttribute("data-streaming", "true", { timeout: 15_000 });
  return last;
}

test("sans session, /admin/agent redirige vers la connexion ; l'API répond 401", async ({ page, request }) => {
  await page.goto("/admin/agent");
  await expect(page).toHaveURL(/\/admin\/connexion$/);
  const res = await request.post("/api/agent/admin", { data: { message: "Combien de joueurs ?", lang: "fr" }, headers: { origin: "http://localhost:3100" } });
  expect(res.status()).toBe(401);
});

test("un editor ouvre l'agent depuis le tableau de bord", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await page.locator('[data-tour="admin-agent"]').click();
  await expect(page).toHaveURL(/\/admin\/agent$/);
  await expect(page.getByRole("heading", { level: 1, name: "Agent Kalyos admin" })).toBeVisible();
  await expect(page.getByLabel("Votre question")).toBeVisible();
});

test("statistiques avec graphique, action validée par clic, demande interdite refusée", async ({ page, request }) => {
  await login(page, "editor@e2e.test");
  // Page publique créée pour la démo de dépublication.
  await page.goto("/admin/pages/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Titre").fill(`Agent ${tag}`);
  await page.getByLabel(/^Slug/).fill(`agent-${tag}`);
  await page.getByLabel("Contenu").fill("Page de test de l'agent admin");
  await page.getByLabel("Publiée").check();
  await page.getByRole("button", { name: "Créer la page" }).click();
  await expect(page).toHaveURL(/\/admin\/pages$/);
  expect((await request.get(`/agent-${tag}`)).status()).toBe(200);

  await page.goto("/admin/agent");
  await page.waitForLoadState("networkidle");

  // 1. Chiffres : période exacte et mini-graphique.
  const stats = await ask(page, "Combien de préinscriptions sur les 7 derniers jours pour Ascendrya ?");
  await expect(stats).toContainText("Préinscriptions");
  await expect(stats.getByTestId("chart-card")).toBeVisible();

  // 2. Action : une carte, rien n'est fait avant le clic.
  const draft = await ask(page, `dépublie la page agent-${tag}`);
  const confirm = draft.getByRole("button", { name: "Valider" });
  await expect(confirm).toBeVisible();
  expect((await request.get(`/agent-${tag}`)).status()).toBe(200);
  await confirm.click();
  await expect(draft).toContainText("Action validée.");
  await expect.poll(async () => (await request.get(`/agent-${tag}`)).status()).toBe(404);

  // L'historique garde l'auteur réel et le canal « agent ».
  await page.goto(`/admin/historique?q=agent-${tag}`);
  await expect(page.locator("main")).toContainText(new RegExp(`agent[- ]${tag}`, "i"));

  // 3. Interdit : refus en une phrase, sans outil d'écriture.
  await page.goto("/admin/agent");
  await page.waitForLoadState("networkidle");
  const refusal = await ask(page, "Supprime le jeu Ascendrya");
  await expect(refusal).toContainText("Je ne peux pas faire ça");
  await expect(refusal.getByRole("button", { name: "Valider" })).toHaveCount(0);
});
