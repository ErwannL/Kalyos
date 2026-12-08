import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";
import { defaultStack, sampleCrashArchive } from "../src/lib/crash/test-archive";

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test.describe.configure({ mode: "serial" });

const tag = Date.now().toString(36);
const slug = `e2e-crash-${tag}`;
const name = `Jeu Crash ${tag}`;

test("rapport de test reçu avec la clé, classé par version dans /admin/crashs ; mauvaise clé : 401", async ({ page, request }) => {
  // Un owner crée un jeu et génère la clé d'ingestion.
  await login(page, "owner@e2e.test");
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
  expect(key).toMatch(/^kck_/);
  const line = (await page.getByTestId("data-router-url").textContent())!;
  expect(line).toBe(`DataRouterUrl="http://localhost:3100/api/crash/unreal/${slug}/${key}"`);

  // Sans clé ou avec une mauvaise clé : 401.
  const archive = sampleCrashArchive({ guid: `UE4CC-Windows-${tag}-1`, errorMessage: "Access violation <b>test</b>" });
  const url = `/api/crash/unreal/${slug}`;
  const q = "AppID=kalyos&AppVersion=7.1.0&AppEnvironment=Production&UploadType=crashreports&UserID=anon";
  expect((await request.post(`${url}?${q}`, { data: archive })).status()).toBe(401);
  expect((await request.post(`${url}?${q}&key=kck_mauvaise`, { data: archive })).status()).toBe(401);

  // Avec la clé : accepté ; un second crash (adresses différentes) d'une autre version tombe dans le même groupe.
  const ok = await request.post(`${url}?${q}&key=${key}`, { data: archive });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ duplicate: false });
  const second = sampleCrashArchive({
    guid: `UE4CC-Windows-${tag}-2`,
    callStack: defaultStack("0x00007ff7deadbeef", "1a2b3c"),
  });
  expect((await request.post(`${url}?${q.replace("7.1.0", "7.2.0")}&key=${key}`, { data: second })).status()).toBe(200);
  // Renvoi du même rapport : idempotent.
  const dup = await request.post(`${url}?${q}&key=${key}`, { data: archive });
  expect(await dup.json()).toMatchObject({ duplicate: true });

  // Visible et classé dans l'admin.
  await page.goto("/admin/crashs");
  await page.getByLabel("Jeu").selectOption({ label: name });
  await page.getByRole("button", { name: "Filtrer" }).click();
  const row = page.getByRole("row").filter({ hasText: name }).first();
  await expect(row).toContainText("2"); // 2 occurrences, un seul groupe
  await expect(page.getByTestId("by-version").getByRole("row", { name: /7\.1\.0/ })).toContainText("1");
  await expect(page.getByTestId("by-version").getByRole("row", { name: /7\.2\.0/ })).toContainText("1");

  await page.getByLabel("Version").fill("7.2.0");
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(page.getByRole("link", { name: /Crash : / })).toHaveCount(1);

  // Détail : pile, versions, archive téléchargeable, statut.
  await page.getByRole("link", { name: /Crash : / }).click();
  await expect(page.getByTestId("call-stack")).toContainText("KalyosGame-Win64-Shipping");
  await expect(page.getByRole("row", { name: "7.1.0 1" })).toBeVisible();
  const href = (await page.getByRole("link", { name: /Télécharger/ }).first().getAttribute("href"))!;
  const dl = await page.request.get(href);
  expect(dl.status()).toBe(200);
  expect(dl.headers()["content-disposition"]).toContain("attachment");
  expect((await dl.body()).subarray(0, 3).toString()).toBe("CR1");
  await page.getByLabel("Statut").selectOption("en-cours");
  await page.getByRole("button", { name: "Enregistrer le statut" }).click();
  await expect(page.getByLabel("Statut")).toHaveValue("en-cours");

  // Jamais servie publiquement, ni sans session.
  const anon = await request.get(href, { maxRedirects: 0 });
  expect(anon.status()).not.toBe(200);
  expect(anon.status()).toBeGreaterThanOrEqual(300);
  expect((await request.get(`/media/${href.split("/").pop()}`)).status()).toBe(404);
});

test("un editor ne voit pas la clé d'ingestion", async ({ page }) => {
  await login(page, "editor@e2e.test");
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: `Éditer ${name}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Éditer ${name}` })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Crash reports et télémétrie" })).toHaveCount(0);
  expect(await page.content()).not.toContain("kck_");
  await page.goto("/admin/crashs");
  await expect(page.getByRole("heading", { level: 1, name: "Crashs" })).toBeVisible();
});
