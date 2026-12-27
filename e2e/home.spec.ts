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

test("navigation accueil -> studio ; les jeux renvoient à leur propre site", async ({ page }) => {
  await page.goto("/?render=lite");
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  // Kalyos n'est plus que le cube : plus d'entrée « Jeux » dans la navigation.
  await expect(nav.getByRole("link", { name: "Jeux" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Ascendrya/ }).first()).toHaveAttribute("href", "https://ascendrya.com/");
  await expect(page.getByRole("link", { name: /Lumiraw/ }).first()).toHaveAttribute("href", "https://games.unicorn-geological.ts.net:8443/");
  await expect(page.getByRole("link", { name: /Ghostline/ }).first()).toHaveAttribute("href", "https://kalyos.unicorn-geological.ts.net/ghostline/");
  await expect(page.getByRole("link", { name: /Deep Sweep/ }).first()).toHaveAttribute("href", "https://kalyos.unicorn-geological.ts.net/deep-sweep/");
  await expect(page.getByRole("link", { name: /Octorail/ }).first()).toHaveAttribute("href", "https://kalyos.unicorn-geological.ts.net/octorail/");
  await expect(page.getByRole("link", { name: /Tuer Hier/ }).first()).toHaveAttribute("href", "https://kalyos.unicorn-geological.ts.net/tuer-hier/");
  await expect(page.getByRole("link", { name: /NORDLYS/ }).first()).toHaveAttribute("href", "https://axolot691.github.io/nordlys-jeu/");
  // Plus de carte provisoire dans le catalogue.
  await expect(page.getByText(/Projet \d|Bientôt dévoilé/)).toHaveCount(0);
  await nav.getByRole("link", { name: "Studio" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByRole("heading", { level: 1, name: "Le studio" })).toBeVisible();
});

test("adresse courte d'un jeu : /ascendrya et /nordlys mènent à leur site, un nom inconnu reste une page introuvable", async ({ request }) => {
  for (const [path, site] of [
    ["/ascendrya", "https://ascendrya.com/"],
    ["/en/ascendrya", "https://ascendrya.com/"],
    ["/nordlys", "https://axolot691.github.io/nordlys-jeu/"],
    ["/en/nordlys", "https://axolot691.github.io/nordlys-jeu/"],
  ] as const) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(307);
    expect(res.headers().location, path).toBe(site);
  }
  expect((await request.get("/inconnu", { maxRedirects: 0 })).status()).toBe(404);
});

test.describe("anciennes URL /jeux : redirection 302, jamais de 404", () => {
  const cases: [string, string][] = [
    ["/jeux/ascendrya", "https://ascendrya.com/"],
    ["/jeux/lumiraw", "https://games.unicorn-geological.ts.net:8443/"],
    ["/en/jeux/ascendrya", "https://ascendrya.com/"],
    ["/jeux", "/"],
    ["/jeux/ghostline", "https://kalyos.unicorn-geological.ts.net/ghostline/"],
    ["/jeux/deep-sweep", "https://kalyos.unicorn-geological.ts.net/deep-sweep/"],
    ["/jeux/octorail", "https://kalyos.unicorn-geological.ts.net/octorail/"],
    ["/jeux/tuer-hier", "https://kalyos.unicorn-geological.ts.net/tuer-hier/"],
    ["/jeux/nordlys", "https://axolot691.github.io/nordlys-jeu/"],
    ["/jeux/projet-6", "/"], // ancienne carte provisoire
    ["/jeux/inconnu", "/"],
    ["/en/jeux", "/en"],
    ["/en/jeux/projet-6", "/en"],
    ["/en/jeux/inconnu", "/en"],
  ];
  for (const [path, target] of cases) {
    test(`${path} -> ${target}`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(302);
      expect(res.headers()["location"]).toBe(target);
    });
  }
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
