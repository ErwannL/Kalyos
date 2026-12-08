import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../playwright.config";
import fixture from "../src/lib/github/fixtures/release-published.json";

test.describe.configure({ mode: "serial" });

const now = new Date().toISOString();
const payload = (action: string) =>
  JSON.stringify({ ...fixture, action, release: { ...fixture.release, created_at: now, published_at: now } });
const sign = (body: string, secret = E2E_WEBHOOK_SECRET) => "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
const headers = (body: string, secret?: string) => ({
  "Content-Type": "application/json",
  "X-GitHub-Event": "release",
  "X-Hub-Signature-256": sign(body, secret),
});

test("liaison GitHub : repo relié, webhook signé -> changelog, bandeau, JSON ; mauvaise signature 401 ; suppression", async ({
  page,
  request,
}) => {
  // Admin : relier Ascendrya au repo.
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill("editor@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: "Éditer Ascendrya" }).click();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: "Importer les releases" })).toBeDisabled();
  await page.getByLabel(/^Repo GitHub/).fill("erwannl/idleproject"); // casse volontairement différente
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);

  // Avant : pas de release.
  expect((await request.get("/api/jeux/ascendrya/derniere-version")).status()).toBe(404);

  // Mauvaise signature / absente.
  const body = payload("published");
  expect((await request.post("/api/webhooks/github", { data: body, headers: headers(body, "mauvais") })).status()).toBe(401);
  const { "X-Hub-Signature-256": _omit, ...noSig } = headers(body);
  void _omit;
  expect((await request.post("/api/webhooks/github", { data: body, headers: noSig })).status()).toBe(401);

  // Ping puis release signée.
  const ping = JSON.stringify({ zen: "Keep it logically awesome.", hook_id: 1 });
  expect((await request.post("/api/webhooks/github", { data: ping, headers: { ...headers(ping), "X-GitHub-Event": "ping" } })).status()).toBe(200);
  expect((await request.post("/api/webhooks/github", { data: body, headers: headers(body) })).status()).toBe(200);

  await page.goto("/jeux/ascendrya");
  await expect(page.getByRole("heading", { level: 2, name: "Changelog" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ascendrya 10.39.0" })).toHaveAttribute(
    "href",
    "https://github.com/ErwannL/idleproject/releases/tag/v10.39.0",
  );
  await expect(page.getByText("Nouvelle ascension")).toBeVisible();
  await expect(page.locator("main script")).toHaveCount(0); // HTML brut non interprété
  const banner = page.getByRole("status").filter({ hasText: "Mise à jour disponible" });
  await expect(banner).toContainText("v10.39.0");

  const json = await request.get("/api/jeux/ascendrya/derniere-version");
  expect(json.status()).toBe(200);
  expect(json.headers()["cache-control"]).toContain("max-age");
  expect(await json.json()).toEqual({
    tag: "v10.39.0",
    name: "Ascendrya 10.39.0",
    publishedAt: now,
    url: "https://github.com/ErwannL/idleproject/releases/tag/v10.39.0",
  });

  // Suppression : disparaît partout.
  const del = payload("deleted");
  expect((await request.post("/api/webhooks/github", { data: del, headers: headers(del) })).status()).toBe(200);
  await page.goto("/jeux/ascendrya");
  await expect(page.getByRole("heading", { name: "Changelog" })).toHaveCount(0);
  await expect(page.getByText("Mise à jour disponible")).toHaveCount(0);
  expect((await request.get("/api/jeux/ascendrya/derniere-version")).status()).toBe(404);
});
