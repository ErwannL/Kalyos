import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

const tag = Date.now().toString(36);

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function createProject(page: Page, name: string) {
  await page.goto("/admin/localize");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom du projet").fill(name);
  await page.getByRole("button", { name: "Créer le projet" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

const CSV = '﻿Key,SourceString\r\nMenu_Play,"Play, now"\r\nMenu_Gate,"Open the Mana gate {0}"\r\nMenu_Quote,"Say ""hi"""\r\n';

test("import CSV, édition manuelle, export identique sauf la cible modifiée", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await createProject(page, `Jeu export ${tag}`);
  await page.setInputFiles("#file", { name: "Game.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await page.getByRole("button", { name: "Importer" }).click();
  await expect(page.getByRole("status")).toContainText("Fichier importé");
  await page.getByRole("link", { name: "Game.csv" }).click();
  await page.waitForLoadState("networkidle");

  const href = (await page.getByRole("link", { name: "Exporter le fichier" }).getAttribute("href"))!;
  const same = await page.request.get(href);
  expect(Buffer.from(await same.body()).equals(Buffer.from(CSV, "utf8"))).toBe(true);

  await page.getByLabel("Traduction de Menu_Play").fill("Jouer, maintenant");
  await page.getByLabel("État de Menu_Play").selectOption("relu");
  await page.getByRole("button", { name: "Enregistrer Menu_Play" }).click();
  // La page se recharge après l'enregistrement : l'état « relu » apparaît.
  await expect(page.getByLabel("État de Menu_Play")).toHaveValue("relu");

  const out = await (await page.request.get(href)).body();
  expect(out.toString("utf8")).toBe(
    '﻿Key,SourceString,fr\r\nMenu_Play,"Play, now","Jouer, maintenant"\r\nMenu_Gate,"Open the Mana gate {0}",\r\nMenu_Quote,"Say ""hi""",\r\n',
  );
});

test("traduction IA factice : traduit-ia et glossaire verrouillé respecté ; refus d'un faux fichier", async ({ page }) => {
  await login(page, "owner@e2e.test");
  await createProject(page, `Jeu IA ${tag}`);
  const projectUrl = page.url();

  await page.setInputFiles("#file", { name: "fake.csv", mimeType: "text/csv", buffer: Buffer.from("\x89PNG\u0000\u0001", "latin1") });
  await page.getByRole("button", { name: "Importer" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();

  await page.goto(`${projectUrl}/memoire`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Terme source").first().fill("Mana");
  await page.getByLabel(/^Traduction \(fr\)/).first().fill("Essence");
  await page.getByLabel(/Verrouillé/).first().check();
  await page.getByLabel(/Rendus à proscrire/).first().fill("Mana");
  await page.getByRole("button", { name: "Ajouter au glossaire" }).click();
  await expect(page.getByRole("status")).toContainText("Enregistré");

  await page.goto(projectUrl);
  await page.waitForLoadState("networkidle");
  await page.setInputFiles("#file", { name: "Game.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await page.getByRole("button", { name: "Importer" }).click();
  await expect(page.getByRole("status")).toContainText("Fichier importé");
  await page.getByRole("link", { name: "Game.csv" }).click();
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "Traduire (IA)" }).click();
  await expect(page.getByRole("group", { name: "Confirmer la traduction IA" })).toContainText("3 entrée(s)");
  await expect(page.getByRole("group", { name: "Confirmer la traduction IA" })).toContainText("tokens");
  await page.getByRole("button", { name: "Confirmer la traduction" }).click();
  await expect(page.getByRole("status").filter({ hasText: "traduite(s)" })).toContainText("3 entrée(s)");

  await expect(page.getByLabel("Traduction de Menu_Gate")).toHaveValue("[fr] Open the Essence gate {0}");
  await expect(page.getByLabel("État de Menu_Gate")).toHaveValue("traduit-ia");
  await expect(page.getByLabel("État de Menu_Play")).toHaveValue("traduit-ia");
});
