import { createHmac } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../playwright.config";
import fixture from "../src/lib/github/fixtures/release-published.json";
import { getDictionary } from "../src/i18n";

/**
 * Chapitre 3 : visite guidée à la première connexion, reprise, « Quoi de neuf », visite admin au premier accès.
 * En e2e (E2E_TEST_ROUTES=1), la visite ne démarre seule qu'avec le cookie `kalyos_tour=on` : les autres specs ne la voient pas.
 */
const o = getDictionary("fr").onboarding;
const a = getDictionary("fr").admin;
const PASSWORD = "mot-de-passe-joueur-e2e";
const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function tourOn(context: BrowserContext, baseURL: string) {
  await context.addCookies([{ name: "kalyos_tour", value: "on", url: baseURL }]);
}

const dialog = (page: Page) => page.getByTestId("tour-dialog");

async function register(page: Page, name: string) {
  await page.goto("/compte/inscription");
  await page.getByLabel("Adresse e-mail", { exact: true }).fill(`${name.toLowerCase()}@e2e.test`);
  await page.getByLabel("Pseudo", { exact: true }).fill(name);
  await page.getByLabel("Mot de passe (12 caractères minimum)").fill(PASSWORD);
  await page.getByLabel(/politique de confidentialité/).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
}

async function playerLogin(page: Page, login: string) {
  await page.goto("/compte/connexion");
  await page.getByLabel("Adresse e-mail ou pseudo", { exact: true }).fill(login);
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/compte$/);
}

async function adminLogin(page: Page, email: string, password = E2E_PASSWORD) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.common.emailAddress).fill(email);
  await page.getByLabel(a.common.password).fill(password);
  await page.getByRole("button", { name: a.login.submit }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Parcourt la visite au bouton « Suivant » jusqu'à la carte demandée (au plus `max` étapes). */
async function nextUntil(page: Page, stepId: string, max = 15) {
  for (let i = 0; i < max; i++) {
    const current = await dialog(page).getAttribute("data-step-id");
    if (current === stepId) return;
    await dialog(page).getByRole("button", { name: o.ui.next, exact: true }).click();
    await expect(dialog(page)).not.toHaveAttribute("data-step-id", current ?? "");
  }
  throw new Error(`étape ${stepId} jamais atteinte`);
}

test.describe.configure({ mode: "serial" });

test("première connexion : la visite démarre, parcourt le site au clavier, se ferme, se reprend et ne revient plus une fois finie", async ({
  page,
  context,
  baseURL,
}) => {
  await tourOn(context, baseURL!);
  await register(page, `Visite_${tag}`);

  // Bienvenue (sur l'accueil), générée depuis la base : nombre de projets réel.
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toHaveAttribute("data-step-id", "welcome");
  await expect(dialog(page).getByRole("heading", { level: 2 })).toHaveText(o.user.welcomeTitle(`Visite_${tag}`));
  await expect(dialog(page)).toContainText(/Aujourd'hui : \d+ projets?/);
  await expect(page).toHaveURL(/\/$/);
  await expect(dialog(page).getByRole("heading", { level: 2 })).toBeFocused();

  // Clavier : flèche droite = étape suivante.
  await page.keyboard.press("ArrowRight");
  await expect(dialog(page)).toHaveAttribute("data-step-id", "projects");
  await expect(dialog(page).getByRole("listitem").first()).toBeVisible();

  // Navigation entre les pages : les étapes du compte ouvrent /compte et surlignent la section.
  await nextUntil(page, "account-subscriptions");
  await expect(page).toHaveURL(/\/compte$/);
  await expect(page.getByTestId("tour-spotlight")).toBeVisible();

  // Échap : la visite se ferme et se reprend depuis le menu « Aide », à la même étape.
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await page.reload();
  await expect(dialog(page)).toBeHidden();
  await page.getByRole("button", { name: o.ui.help }).click();
  await page.getByRole("button", { name: /Reprendre la visite/ }).click();
  await expect(dialog(page)).toHaveAttribute("data-step-id", "account-subscriptions");

  // Étape assistant : le bouton du widget de l'agent utilisateur est surligné, avec 3 questions d'exemple.
  await nextUntil(page, "assistant");
  await expect(page.getByTestId("tour-spotlight")).toBeVisible();
  await expect(dialog(page).locator(".tour-question")).toHaveCount(3);
  // Fin : checklist de démarrage.
  await nextUntil(page, "finish");
  await expect(dialog(page)).toContainText(o.user.checkProfile);
  await expect(dialog(page).getByRole("button", { name: o.ui.finish })).toBeVisible();
  await dialog(page).getByRole("button", { name: o.ui.finish }).click();
  await expect(dialog(page)).toBeHidden();

  // Une fois finie : plus de démarrage automatique, même après rechargement.
  await page.goto("/compte");
  await page.waitForLoadState("networkidle");
  await expect(dialog(page)).toBeHidden();
});

test("étape assistant : une question d'exemple ferme la visite et ouvre l'assistant prérempli", async ({ page, context, baseURL }) => {
  await tourOn(context, baseURL!);
  await register(page, `Assistant_${tag}`);
  await expect(dialog(page)).toBeVisible();
  await nextUntil(page, "assistant");
  const question = dialog(page).locator(".tour-question").first();
  const text = (await question.textContent()) ?? "";
  expect(text.length).toBeGreaterThan(5);
  await question.click();
  await expect(dialog(page)).toBeHidden();
  // Panneau du widget (src/components/agent) : champ prérempli, rien n'est envoyé.
  const field = page.getByRole("dialog").locator("textarea");
  await expect(field).toHaveValue(text);
  await expect(field).toBeFocused();
  // La visite compte comme terminée : elle ne revient pas seule.
  await page.goto("/compte");
  await page.waitForLoadState("networkidle");
  await expect(dialog(page)).toBeHidden();
});

test("« Quoi de neuf » : à la connexion suivante, la release ajoutée apparaît", async ({ page, context, baseURL, request, browser }) => {
  // Préparation (staff) : un jeu existant (« Tuer Hier », que les autres specs ne modifient pas) relié à un repo de test.
  // Pas de nouveau jeu : il changerait la grille du cube 3D que vérifie cube.spec.ts, qui tourne en parallèle.
  const admin = await browser.newPage();
  await adminLogin(admin, "editor@e2e.test");
  await admin.goto("/admin/jeux");
  const name = "Tuer Hier";
  await admin.getByRole("link", { name: a.games.editLabel(name) }).click();
  await admin.waitForLoadState("networkidle");
  await admin.getByLabel(/^Repo GitHub/).fill(`e2e/onboarding-${tag}`);
  await admin.getByRole("button", { name: a.common.save }).click();
  await expect(admin).toHaveURL(/\/admin\/jeux$/);
  await admin.close();

  // Un joueur fait la visite (passée) : l'état actuel est « vu ».
  await tourOn(context, baseURL!);
  const login = `Neuf_${tag}`;
  await register(page, login);
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole("button", { name: o.ui.skip }).click();
  await expect(dialog(page)).toBeHidden();

  // Une release est publiée sur GitHub (webhook signé).
  const now = new Date().toISOString();
  const body = JSON.stringify({
    ...fixture,
    action: "published",
    repository: { ...fixture.repository, full_name: `e2e/onboarding-${tag}`, name: `onboarding-${tag}` },
    release: { ...fixture.release, id: Number.parseInt(tag.slice(-6), 36), tag_name: "v2.0.0", name: `${name} 2.0 (${tag})`, created_at: now, published_at: now },
  });
  const signature = "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex");
  const res = await request.post("/api/webhooks/github", {
    data: body,
    headers: { "Content-Type": "application/json", "X-GitHub-Event": "release", "X-Hub-Signature-256": signature },
  });
  expect(res.status()).toBe(200);

  // Même connexion : pas d'interruption en pleine navigation.
  await page.goto("/compte");
  await page.waitForLoadState("networkidle");
  await expect(dialog(page)).toBeHidden();

  // Connexion suivante : mini-visite « Quoi de neuf » avec la nouvelle release.
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await playerLogin(page, login);
  await expect(dialog(page)).toHaveAttribute("data-tour-kind", "whats-new");
  await expect(dialog(page)).toContainText(o.whatsNew.title);
  const releaseTitle = o.whatsNew.releaseTitle(name, "v2.0.0");
  const titles: string[] = [];
  for (let i = 0; i < 8; i++) {
    titles.push((await dialog(page).getByRole("heading", { level: 2 }).textContent()) ?? "");
    const last = dialog(page).getByRole("button", { name: o.ui.finish });
    if (await last.isVisible()) break;
    await dialog(page).getByRole("button", { name: o.ui.next, exact: true }).click();
  }
  expect(titles).toContain(releaseTitle);
  // Rien de ce que le joueur a déjà vu (bienvenue, projets inchangés).
  expect(titles.some((t) => t.startsWith("Bienvenue"))).toBe(false);
  await dialog(page).getByRole("button", { name: o.ui.finish }).click();

  // Vue : plus rien à la connexion d'après.
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await playerLogin(page, login);
  await page.waitForLoadState("networkidle");
  await expect(dialog(page)).toBeHidden();
});

test("visite admin : un compte qui reçoit les droits la voit une fois, dans l'admin", async ({ page, context, baseURL, browser }) => {
  // L'owner crée un compte staff (droits admin donnés).
  const owner = await browser.newPage();
  await adminLogin(owner, "owner@e2e.test");
  await owner.goto("/admin/utilisateurs");
  const email = `staff-${tag}@e2e.test`;
  const password = "mot-de-passe-staff-e2e";
  await owner.getByLabel(a.common.name).fill(`Staff ${tag}`);
  await owner.getByLabel(a.common.emailAddress).fill(email);
  await owner.getByLabel(/Mot de passe/).fill(password);
  await owner.getByRole("button", { name: a.users.create }).click();
  await expect(owner.locator("main").getByRole("status")).toBeVisible();
  await owner.close();

  await tourOn(context, baseURL!);
  await adminLogin(page, email, password);
  await expect(dialog(page)).toHaveAttribute("data-tour-kind", "admin");
  await expect(dialog(page)).toHaveAttribute("data-step-id", "admin-welcome");
  await expect(dialog(page).getByRole("heading", { level: 2 })).toHaveText(o.admin.welcomeTitle(`Staff ${tag}`));
  await nextUntil(page, "admin-games");
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await nextUntil(page, "admin-github");
  await expect(page).toHaveURL(/\/admin\/jeux\/.+/);
  await nextUntil(page, "admin-finish");
  await dialog(page).getByRole("button", { name: o.ui.finish }).click();
  await expect(dialog(page)).toBeHidden();

  // Une seule fois.
  await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  await expect(dialog(page)).toBeHidden();
  // Relançable depuis « Aide » ; mesure visible dans le tableau de bord.
  await page.getByRole("button", { name: o.ui.help }).click();
  await expect(page.getByRole("button", { name: o.ui.startAdminTour })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("block-onboarding")).toBeVisible();
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("visiteur sans compte : visite lancée depuis « Aide », en feuille du bas, accessible", async ({ page }) => {
    await page.goto("/presse");
    await page.getByRole("button", { name: o.ui.help }).click();
    await page.getByRole("button", { name: o.ui.startUserTour }).click();
    await expect(dialog(page)).toHaveAttribute("data-mode", "sheet");
    await expect(dialog(page)).toContainText(o.user.durationMobile);
    const results = await new AxeBuilder({ page }).include('[data-testid="tour-dialog"]').analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    await dialog(page).getByRole("button", { name: o.ui.skip }).click();
    await expect(dialog(page)).toBeHidden();
  });
});
