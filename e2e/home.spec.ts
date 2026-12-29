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
    await page.goto(baseURL ?? `http://localhost:${process.env.E2E_PORT ?? 3100}`);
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

test("navigation accueil -> studio ; les jeux de l'accueil et des dossiers mènent à leur fiche", async ({ page }) => {
  await page.goto("/?render=lite");
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(nav.getByRole("link", { name: "Jeux" })).toHaveAttribute("href", "/jeux");
  for (const [name, slug] of [["Ascendrya", "ascendrya"], ["Lumiraw", "lumiraw"], ["Deep Sweep", "deep-sweep"], ["Octorail", "octorail"]]) {
    await expect(page.getByRole("link", { name: new RegExp(name!) })).toHaveAttribute("href", `/jeux/${slug}`);
  }
  for (const name of ["Jeux de voitures", "Jeux de tir"]) await expect(page.getByRole("link", { name: new RegExp(`^Ouvrir le dossier ${name}`) })).toBeVisible();
  await expect(page.getByRole("link", { name: /Ghostline|Tuer Hier|Ricochet/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Voir les \d+ jeux$/ })).toHaveAttribute("href", "/jeux");
  await expect(page.getByRole("link", { name: /GitHub/ })).toHaveCount(0);
  // Pas de carte provisoire à l'accueil.
  await expect(page.getByText(/Projet \d|Bientôt dévoilé/)).toHaveCount(0);
  await nav.getByRole("link", { name: "Studio" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByRole("heading", { level: 1, name: "Le studio" })).toBeVisible();
});

test("adresse courte d'un jeu : /ascendrya mène à son site, un nom inconnu reste une page introuvable", async ({ request }) => {
  for (const path of ["/ascendrya", "/en/ascendrya"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(307);
    expect(res.headers().location, path).toBe("https://ascendrya.com/");
  }
  expect((await request.get("/inconnu", { maxRedirects: 0 })).status()).toBe(404);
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
  await page.keyboard.press("Tab");
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Jeux" })).toBeFocused();
});

test.describe("accueil léger à 390 px : dossiers", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("ouvrir un dossier sur place, sans saut de page, puis revenir", async ({ page }) => {
    await page.goto("/?render=lite");
    await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-ready", "true");
    const card = page.getByRole("link", { name: /^Ouvrir le dossier Jeux de voitures/ });
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await expect(page).toHaveURL(/\?render=lite&dossier=jeux-de-voitures$/);
    const title = page.getByRole("heading", { level: 2, name: "Jeux de voitures" });
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(page.getByRole("link", { name: /Ghostline/ })).toHaveAttribute("href", "/jeux/ghostline");
    await expect(page.getByRole("link", { name: /NORDLYS/ })).toHaveAttribute("href", "/jeux/nordlys");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await page.goBack();
    await expect(card).toBeAttached();
    await page.goForward();
    await page.getByRole("link", { name: "Retour" }).click();
    await expect(page).toHaveURL(/\?render=lite$/);
    await expect(page.getByRole("heading", { level: 2, name: "Nos jeux" })).toBeFocused();
  });

  test("lien partagé, même sans JavaScript ; en anglais, pas de transition de page", async ({ page, browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const nojs = await ctx.newPage();
    await nojs.goto(`http://localhost:${process.env.E2E_PORT ?? 3100}/?dossier=jeux-de-voitures`);
    await expect(nojs.getByRole("link", { name: /NORDLYS/ })).toHaveAttribute("href", "/jeux/nordlys");
    await ctx.close();

    await page.goto("/en?render=lite");
    await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-ready", "true");
    await page.getByRole("link", { name: /^Open the folder Jeux de voitures/ }).click();
    await expect(page).toHaveURL(/\/en\?render=lite&dossier=jeux-de-voitures$/);
    await expect(page.getByRole("link", { name: /Ghostline/ })).toHaveAttribute("href", "/en/jeux/ghostline");
    expect(await page.evaluate(() => document.documentElement.dataset.cubeTransitions ?? null)).toBeNull();
  });
});
