import { chromium, expect, test } from "@playwright/test";
import { existsSync } from "node:fs";

const localChromium = "/opt/pw-browsers/chromium";

test("la page d'accueil charge avec le titre Kalyos", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Kalyos/);
  await expect(page.getByRole("heading", { level: 1, name: "Kalyos" })).toBeVisible();
  await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-mode", /^(3d|lite)$/);
});

test("sans WebGL : mode lite, aucun canvas, aucune requête three", async ({ baseURL }) => {
  const browser = await chromium.launch({
    executablePath: existsSync(localChromium) ? localChromium : undefined,
    args: ["--disable-webgl", "--disable-3d-apis"],
  });
  try {
    const page = await browser.newPage();
    const scripts: string[] = [];
    page.on("request", (r) => {
      if (r.resourceType() === "script") scripts.push(r.url());
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(baseURL ?? "http://localhost:3100");
    const hero = page.locator("[data-render-mode]");
    await expect(hero).toHaveAttribute("data-render-ready", "true");
    await expect(hero).toHaveAttribute("data-render-mode", "lite");
    expect(
      await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
      }),
    ).toBe(false);
    await expect(page.locator("canvas")).toHaveCount(0);

    // Aucun chunk contenant three n'a été demandé.
    const bodies = await Promise.all(
      [...new Set(scripts)].map(async (u) => (await page.request.get(u)).text()),
    );
    expect(bodies.some((b) => b.includes("WebGLRenderer"))).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("navigation accueil -> studio -> Ascendrya", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Studio" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByRole("heading", { level: 1, name: "Le studio" })).toBeVisible();
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Jeux" }).click();
  await page.getByRole("link", { name: /Ascendrya/ }).click();
  await expect(page).toHaveURL(/\/jeux\/ascendrya$/);
  await expect(page.getByRole("heading", { level: 1, name: "Ascendrya" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Voir le site ascendrya\.com/ })).toHaveAttribute(
    "href",
    "https://ascendrya.com",
  );
});

test("un jeu provisoire affiche « Bientôt dévoilé »", async ({ page }) => {
  await page.goto("/jeux/projet-3");
  await expect(page.getByText("Bientôt dévoilé").first()).toBeVisible();
});

test("slug inconnu : 404", async ({ page }) => {
  const res = await page.goto("/jeux/inconnu");
  expect(res?.status()).toBe(404);
});

test("pages légales accessibles depuis le pied de page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Mentions légales" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mentions légales" })).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Confidentialité" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("confidentialité");
});

test("navigation clavier : lien d'évitement puis navigation", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu principal" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Kalyos", exact: true }).first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Accueil" }),
  ).toBeFocused();
});
