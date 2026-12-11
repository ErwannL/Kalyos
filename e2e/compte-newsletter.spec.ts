import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "mot-de-passe-joueur-e2e";
const tag = Date.now().toString(36);

async function register(page: Page, email: string) {
  await page.goto("/compte/inscription");
  await page.getByLabel("Adresse e-mail", { exact: true }).fill(email);
  await page.getByLabel("Pseudo", { exact: true }).fill(`News_${Math.random().toString(36).slice(2, 10)}`);
  await page.getByLabel("Mot de passe (12 caractères minimum)").fill(PASSWORD);
  await page.getByLabel(/politique de confidentialité/).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/compte$/);
}

test("compte : abonnement avec consentement et confirmation, isolation entre joueurs, désabonnement, export, suppression", async ({
  page,
  browser,
  request,
}) => {
  const email = `cn-${tag}@e2e.test`;
  await register(page, email);
  await page.waitForLoadState("networkidle");
  const section = page.getByRole("heading", { name: "Newsletter et préinscriptions" });
  await expect(section).toBeVisible();
  await expect(page.getByText("Aucun abonnement pour l'instant.")).toBeVisible();

  // Case de consentement jamais pré-cochée ; aucun champ e-mail (adresse du compte).
  const box = page.getByRole("checkbox").first();
  await expect(box).not.toBeChecked();
  await box.check();
  await page.getByRole("button", { name: "S'abonner : Newsletter du studio" }).click();
  const list = page.getByRole("list", { name: "Mes abonnements" });
  await expect(list).toContainText("Newsletter du studio : en attente de confirmation");

  // Double opt-in conservé : e-mail de confirmation envoyé à l'adresse du compte.
  let text = "";
  await expect
    .poll(async () => {
      const res = await request.get(`/api/test/mails?to=${encodeURIComponent(email)}`);
      text = ((await res.json()) as { messages: { text: string }[] }).messages.at(-1)?.text ?? "";
      return text;
    })
    .toContain("/abonnement/confirmer");
  const confirmUrl = text.split("\n").find((l) => l.includes("/abonnement/confirmer"))!.trim();
  await page.goto(confirmUrl);
  await page.getByRole("button", { name: "Confirmer mon inscription" }).click();
  await expect(page.getByRole("heading", { name: "Inscription confirmée" })).toBeVisible();
  await page.goto("/compte");
  await expect(page.getByRole("list", { name: "Mes abonnements" })).toContainText("Newsletter du studio : confirmé");

  // Un autre joueur ne voit pas cet abonnement.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await register(other, `cn-autre-${tag}@e2e.test`);
  await expect(other.getByText("Aucun abonnement pour l'instant.")).toBeVisible();
  await expect(other.getByText(email)).toHaveCount(0);
  await ctx.close();

  // Export RGPD.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Exporter mes données (JSON)" }).click(),
  ]);
  const exported = JSON.parse(readFileSync((await download.path())!, "utf8")) as { newsletter_subscriptions: { list: string; confirmed_at: string }[] };
  expect(exported.newsletter_subscriptions).toHaveLength(1);
  expect(exported.newsletter_subscriptions[0]).toMatchObject({ list: "newsletter" });

  // Désabonnement en un clic.
  await page.getByRole("button", { name: "Me désabonner : Newsletter du studio" }).click();
  await expect(page.getByText("Aucun abonnement pour l'instant.")).toBeVisible();
  await expect(page.getByRole("button", { name: "S'abonner : Newsletter du studio" })).toBeVisible();

  // Réabonnement puis suppression du compte : l'abonnement disparaît avec lui (re-vérifié en se réinscrivant).
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "S'abonner : Newsletter du studio" }).click();
  await expect(page.getByRole("list", { name: "Mes abonnements" })).toBeVisible();
  await page.getByLabel("Mot de passe (confirmation)").fill(PASSWORD);
  await page.getByRole("button", { name: "Supprimer définitivement mon compte" }).click();
  await expect(page).toHaveURL(/\/compte\/connexion/);
  await register(page, email);
  await expect(page.getByText("Aucun abonnement pour l'instant.")).toBeVisible();
});
