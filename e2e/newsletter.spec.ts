import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

const tag = Date.now().toString(36);

async function adminLogin(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/**
 * Plus aucun jeu du catalogue n'est « En projet » : le test ouvre lui-même les préinscriptions d'un jeu que les autres specs
 * ne modifient pas. Pas de nouveau jeu : il changerait la grille du cube 3D que vérifie cube.spec.ts, qui tourne en parallèle.
 */
const PREREG = { slug: "deep-sweep", name: "Deep Sweep", status: "sorti" };

async function setStatus(admin: Page, name: string, status: string) {
  await admin.goto("/admin/jeux");
  await admin.getByRole("link", { name: `Éditer ${name}` }).click();
  await expect(admin.getByRole("heading", { level: 1, name: `Éditer ${name}` })).toBeVisible();
  await admin.waitForLoadState("networkidle");
  await admin.getByLabel("Statut", { exact: true }).selectOption(status);
  await admin.getByRole("button", { name: "Enregistrer" }).click();
  await expect(admin).toHaveURL(/\/admin\/jeux$/);
}

async function mailLinks(request: APIRequestContext, to: string) {
  let text = "";
  await expect
    .poll(async () => {
      const res = await request.get(`/api/test/mails?to=${encodeURIComponent(to)}`);
      const { messages } = (await res.json()) as { messages: { text: string }[] };
      text = messages.at(-1)?.text ?? "";
      return text;
    })
    .toContain("/abonnement/confirmer");
  const url = (kind: string) => text.split("\n").find((l) => l.includes(`/abonnement/${kind}`))!.trim();
  return { confirm: url("confirmer"), unsubscribe: url("desinscrire") };
}

async function confirm(page: Page, url: string) {
  await page.goto(url);
  // L'affichage seul ne confirme pas : il faut cliquer sur le bouton.
  await expect(page.getByRole("heading", { name: "Confirmer votre inscription" })).toBeVisible();
  await page.getByRole("button", { name: "Confirmer mon inscription" }).click();
  await expect(page.getByRole("heading", { name: "Inscription confirmée" })).toBeVisible();
}

const subscribeHome = async (page: Page, email: string, consent = true) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("region", { name: "La newsletter du studio" });
  await form.getByLabel("Adresse e-mail", { exact: true }).fill(email);
  const box = form.getByRole("checkbox");
  await expect(box).not.toBeChecked(); // jamais pré-cochée
  if (consent) await box.check();
  await form.getByRole("button", { name: "M'inscrire à la newsletter" }).click();
  return form;
};

test("newsletter : inscription, confirmation, visible dans l'admin, désinscription, disparu", async ({ page, browser, request }) => {
  const email = `news-${tag}@e2e.test`;
  const form = await subscribeHome(page, email);
  await expect(form.getByRole("status")).toContainText("e-mail de confirmation");

  const links = await mailLinks(request, email);
  await confirm(page, links.confirm);

  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await adminLogin(admin, "owner@e2e.test");
  await admin.goto("/admin/abonnements");
  const row = admin.getByTestId("sub-list").getByRole("row", { name: new RegExp(email) });
  await expect(row).toContainText("Confirmé");
  await expect(row).toContainText("Newsletter du studio");
  await expect(admin.getByTestId("sub-counts")).toContainText("Newsletter du studio");

  // Le simple affichage du lien ne désinscrit pas (préchargement) : la ligne est toujours là.
  await page.goto(links.unsubscribe);
  await expect(page.getByRole("button", { name: "Me désinscrire" })).toBeVisible();
  await admin.reload();
  await expect(admin.getByTestId("sub-list")).toContainText(email);
  await page.getByRole("button", { name: "Me désinscrire" }).click();
  await expect(page.getByRole("heading", { name: "Vous êtes désinscrit(e)" })).toBeVisible();
  await admin.reload();
  await expect(admin.getByTestId("sub-list")).not.toContainText(email);
  await ctx.close();
});

test("réponse identique pour une adresse déjà inscrite (pas d'énumération)", async ({ page, request }) => {
  const email = `dup-${tag}@e2e.test`;
  const f1 = await subscribeHome(page, email);
  const t1 = await f1.getByRole("status").textContent();
  const links = await mailLinks(request, email);
  await confirm(page, links.confirm);
  const f2 = await subscribeHome(page, email);
  expect(await f2.getByRole("status").textContent()).toBe(t1);
});

test("consentement non coché : refus, aucune inscription", async ({ page, request }) => {
  const email = `noconsent-${tag}@e2e.test`;
  const form = await subscribeHome(page, email, false);
  // La validation native bloque l'envoi : le formulaire reste, pas de message de succès.
  await expect(form.getByRole("status")).toHaveCount(0);
  await expect(form.getByRole("checkbox")).toBeVisible();
  const res = await request.get(`/api/test/mails?to=${encodeURIComponent(email)}`);
  expect(((await res.json()) as { messages: unknown[] }).messages).toHaveLength(0);
});

test("préinscription à un jeu passé en-projet, depuis le compte joueur ; absente pour un jeu en cours ou sorti", async ({ page, browser, request }) => {
  // Kalyos n'a plus de page par jeu : la préinscription à un jeu en projet passe par « Mon compte ».
  const ctx = await browser.newContext();
  const ed = await ctx.newPage();
  await adminLogin(ed, "editor@e2e.test");
  await setStatus(ed, PREREG.name, "en-projet");

  const email = `prereg-${tag}@e2e.test`;
  await page.goto("/compte/inscription");
  await page.getByLabel("Adresse e-mail", { exact: true }).fill(email);
  await page.getByLabel("Pseudo", { exact: true }).fill(`Prereg_${Math.random().toString(36).slice(2, 10)}`);
  await page.getByLabel("Mot de passe (12 caractères minimum)").fill("mot-de-passe-joueur-e2e");
  await page.getByLabel(/politique de confidentialité/).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/compte$/);
  await page.waitForLoadState("networkidle");
  for (const name of ["Ascendrya", "Tuer Hier", "Octorail"]) await expect(page.getByRole("button", { name: `S'abonner : ${name}` })).toHaveCount(0);
  const section = page.locator("form").filter({ has: page.getByRole("button", { name: `S'abonner : ${PREREG.name}` }) });
  await expect(section.getByRole("checkbox")).not.toBeChecked();
  await section.getByRole("checkbox").check();
  await section.getByRole("button", { name: `S'abonner : ${PREREG.name}` }).click();
  // Une fois abonné, le formulaire de ce jeu quitte la page : l'abonnement apparaît dans « Mes abonnements », en attente.
  await expect(page.getByRole("list", { name: "Mes abonnements" })).toContainText(`${PREREG.name} : en attente de confirmation par e-mail`);
  await expect(page.getByRole("button", { name: `S'abonner : ${PREREG.name}` })).toHaveCount(0);

  const links = await mailLinks(request, email);
  await confirm(page, links.confirm);

  // Un éditeur voit l'adresse masquée, sans export ni suppression.
  await ed.goto(`/admin/abonnements?jeu=${PREREG.slug}`);
  await expect(ed.getByTestId("sub-list")).not.toContainText(email);
  await expect(ed.getByTestId("sub-list")).toContainText("p***@e2e.test");
  await expect(ed.getByRole("link", { name: /Exporter/ })).toHaveCount(0);
  await expect(ed.getByRole("button", { name: /Supprimer/ })).toHaveCount(0);
  expect((await ed.request.get("/admin/abonnements/export")).status()).toBe(403);

  // Le propriétaire exporte (confirmés seulement) et peut supprimer.
  const octx = await browser.newContext();
  const ow = await octx.newPage();
  await adminLogin(ow, "owner@e2e.test");
  const csv = await ow.request.get("/admin/abonnements/export");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain(email);
  await ow.goto(`/admin/abonnements?jeu=${PREREG.slug}`);
  await ow.getByRole("button", { name: /Supprimer/ }).first().click();
  await ow.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(ow.getByTestId("sub-list")).not.toContainText(email);
  await octx.close();

  // Le jeu reprend son statut : ses préinscriptions se ferment, il ne reste que la newsletter du studio.
  await setStatus(ed, PREREG.name, PREREG.status);
  await ctx.close();
  await page.goto("/compte");
  await expect(page.getByRole("button", { name: "S'abonner : Newsletter du studio" })).toBeVisible();
  await expect(page.getByRole("button", { name: `S'abonner : ${PREREG.name}` })).toHaveCount(0);
});

test("e-mail : en-têtes List-Unsubscribe et désinscription POST one-click", async ({ page, request }) => {
  const email = `oneclick-${tag}@e2e.test`;
  await subscribeHome(page, email);
  const res = await request.get(`/api/test/mails?to=${encodeURIComponent(email)}`);
  const { messages } = (await res.json()) as { messages: { headers: Record<string, string> }[] };
  const h = messages.at(-1)!.headers;
  expect(h["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  const url = h["List-Unsubscribe"]!.replace(/^<|>$/g, "");
  const post = await request.post(url, { data: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } });
  expect(post.status()).toBe(200);
});

test("la route de test des e-mails et les pages de jeton refusent les valeurs invalides", async ({ page }) => {
  await page.goto("/abonnement/confirmer?token=nimportequoi");
  await expect(page.getByRole("heading", { name: "Lien invalide" })).toBeVisible();
  await page.goto("/abonnement/desinscrire?token=nimportequoi");
  await expect(page.getByRole("heading", { name: "Lien invalide" })).toBeVisible();
});

test("le tableau de bord affiche les comptes d'abonnements", async ({ page }) => {
  await adminLogin(page, "owner@e2e.test");
  await expect(page.getByTestId("block-subscriptions")).toContainText("Newsletter du studio");
});
