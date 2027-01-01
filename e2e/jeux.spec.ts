import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Catalogue du seed : 8 jeux, dont Lumiraw dans « Outils », deux dans « Jeux de voitures » et deux dans « Jeux de tir ». Ricochet n'est qu'annoncé.
const PLAYABLE = ["ascendrya", "lumiraw", "ghostline", "nordlys", "deep-sweep", "octorail", "tuer-hier"];
const SLUGS = [...PLAYABLE, "ricochet"];

async function wcagViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.map((v) => ({ id: v.id, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
}

const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
const main = (page: Page) => page.locator("main");

test("navigation vers « Tous les jeux », puis la fiche d'un jeu et retour au dossier", async ({ page }) => {
  await page.goto("/studio");
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Jeux" }).click();
  await expect(page).toHaveURL(/\/jeux$/);
  await expect(page.getByRole("heading", { level: 1, name: "Tous les jeux" })).toBeVisible();
  for (const slug of SLUGS) await expect(main(page).locator(`a[href="/jeux/${slug}"]`)).toBeVisible();
  const cars = page.locator("section#jeux-de-voitures");
  await expect(cars.getByRole("heading", { level: 2, name: /Jeux de voitures/ })).toBeVisible();
  // D'autres specs rangent leur jeu de test dans ce dossier : on vérifie la présence des deux jeux, pas le nombre.
  for (const slug of ["ghostline", "nordlys"]) await expect(cars.locator(`a[href="/jeux/${slug}"]`)).toBeVisible();
  for (const slug of ["tuer-hier", "ricochet"]) await expect(page.locator("section#jeux-de-tir").locator(`a[href="/jeux/${slug}"]`)).toBeVisible();
  await expect(page.locator("section#outils").locator(`a[href="/jeux/lumiraw"]`)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /Hors dossier/ })).toBeVisible();

  await cars.getByRole("link", { name: /Ghostline/ }).click();
  await expect(page).toHaveURL(/\/jeux\/ghostline$/);
  await expect(page).toHaveTitle("Ghostline | Kalyos");
  await expect(page.getByRole("heading", { level: 1, name: "Ghostline" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Jouer", exact: true })).toHaveAttribute("href", "https://kalyos.unicorn-geological.ts.net/ghostline/");
  await expect(main(page).getByRole("link", { name: "Jouer", exact: true })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByRole("region", { name: "Dans le même dossier" }).getByRole("link", { name: /NORDLYS/ })).toHaveAttribute("href", "/jeux/nordlys");
  await expect(main(page).getByText("Gratuit.", { exact: true })).toBeVisible();

  await page.getByRole("navigation", { name: "Fil d'Ariane" }).getByRole("link", { name: "Jeux de voitures" }).click();
  await expect(page).toHaveURL(/\/jeux#jeux-de-voitures$/);
});

test("un jeu à l'accueil : pas de dossier ; bouton selon le mode de jeu", async ({ page }) => {
  await page.goto("/jeux/ascendrya");
  await expect(main(page).getByRole("link", { name: "Voir le site du jeu" })).toHaveAttribute("href", "https://ascendrya.com/");
  await expect(page.getByRole("heading", { name: "Dans le même dossier" })).toHaveCount(0);
  await page.goto("/jeux/octorail");
  await expect(main(page).getByRole("link", { name: "Télécharger", exact: true })).toBeVisible();
  await page.goto("/jeux/deep-sweep");
  await expect(main(page).getByRole("link", { name: "Jouer", exact: true })).toBeVisible();
});

test("Ricochet, annoncé avant sa mise en ligne : ni bouton ni adresse courte, mais son dossier et l'autre jeu de tir", async ({ page, request }) => {
  await page.goto("/jeux/ricochet");
  await expect(page.getByRole("heading", { level: 1, name: "Ricochet" })).toBeVisible();
  await expect(main(page).getByText("Ce projet sera bientôt dévoilé.")).toBeVisible();
  await expect(main(page).locator(".btn")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Fil d'Ariane" }).getByRole("link", { name: "Jeux de tir" })).toHaveAttribute("href", "/jeux#jeux-de-tir");
  await expect(page.getByRole("region", { name: "Dans le même dossier" }).getByRole("link", { name: /Tuer Hier/ })).toHaveAttribute("href", "/jeux/tuer-hier");
  expect((await request.get("/ricochet", { maxRedirects: 0 })).status()).toBe(404);
});

test.describe("bandes-annonces", () => {
  for (const slug of ["tuer-hier", "ghostline"]) {
    test(`${slug} : à droite du titre, jamais lancée seule`, async ({ page, request }) => {
      const videoRequests: string[] = [];
      page.on("request", (r) => {
        if (r.url().endsWith(".mp4")) videoRequests.push(r.url());
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/jeux/${slug}`);
      await page.waitForLoadState("networkidle");
      const video = main(page).locator(".fiche-trailer video");
      await expect(video).toHaveAttribute("controls", "");
      expect(await video.evaluate((v: HTMLVideoElement) => v.paused && !v.autoplay)).toBe(true);
      expect(videoRequests, "rien n'est téléchargé avant l'appui").toEqual([]);
      const [panel, trailer] = [(await page.locator(".fiche-panel").boundingBox())!, (await page.locator(".fiche-trailer").boundingBox())!];
      expect(trailer.x).toBeGreaterThanOrEqual(panel.x + panel.width - 1);
      expect(Math.abs(trailer.y - panel.y)).toBeLessThan(2);

      // Le bouton lance le téléchargement (le Chromium des essais ne sait pas toujours lire le H.264 : on ne juge pas l'image).
      const asked = page.waitForRequest((r) => r.url().endsWith(".mp4"));
      await main(page).getByRole("button", { name: "Voir la bande-annonce" }).click();
      await asked;

      // Lecture par morceaux : sans elle, Safari ne lit pas la vidéo et la barre de temps ne répond pas.
      const part = await request.get((await video.locator("source").getAttribute("src"))!, { headers: { Range: "bytes=0-99" } });
      expect(part.status()).toBe(206);
      expect(part.headers()["content-type"]).toBe("video/mp4");
      expect(part.headers()["cache-control"]).toContain("immutable");
      expect((await part.body()).length).toBe(100);
      expect((await request.get((await video.getAttribute("poster"))!)).headers()["content-type"]).toBe("image/jpeg");
    });
  }

  test("vidéo introuvable : un message, et le bouton reste pour réessayer", async ({ page }) => {
    await page.route("**/*.mp4", (route) => route.fulfill({ status: 503 }));
    await page.goto("/jeux/ghostline");
    await page.waitForLoadState("networkidle");
    const watch = main(page).getByRole("button", { name: "Voir la bande-annonce" });
    await watch.click();
    await expect(page.locator(".fiche-trailer")).toContainText("La vidéo ne se charge pas");
    await expect(watch).toBeVisible();
  });

  test("avertissement d'éclairs, et rien sur une fiche sans vidéo", async ({ page }) => {
    await page.goto("/jeux/tuer-hier");
    await expect(page.locator(".fiche-trailer")).toContainText("éclairs rapides");
    await page.goto("/en/jeux/tuer-hier");
    await expect(page.locator(".fiche-trailer")).toContainText("rapid flashes");
    await page.goto("/jeux/octorail");
    await expect(page.locator(".fiche-trailer")).toHaveCount(0);
  });
});

test("fiche en anglais : interface traduite, liens préfixés, aperçu et hreflang", async ({ page }) => {
  await page.goto("/en/jeux/ghostline");
  await expect(main(page).getByRole("link", { name: "Play", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Games" })).toHaveAttribute("href", "/en/jeux");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Ghostline");
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /Course en 3D/);
  // L'image d'aperçu et le nom du site viennent toujours du layout.
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /og-image\.png/);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "Kalyos");
  const alternates = await page
    .locator("link[rel='alternate'][hreflang]")
    .evaluateAll((els) => els.map((e) => `${e.getAttribute("hreflang")} ${new URL((e as HTMLLinkElement).href).pathname}`));
  expect(alternates.sort()).toEqual(["en /en/jeux/ghostline", "fr /jeux/ghostline", "x-default /jeux/ghostline"]);
});

test.describe("adresses inconnues : la liste des jeux, jamais une erreur", () => {
  for (const [path, target] of [
    ["/jeux/inconnu", "/jeux"],
    ["/jeux/projet-6", "/jeux"],
    ["/jeux/PAS%20UN%20SLUG", "/jeux"],
    ["/en/jeux/inconnu", "/en/jeux"],
  ] as const) {
    test(`${path} -> ${target}`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      expect(res.headers().location).toBe(target);
    });
  }

  test("deux segments : page introuvable propre", async ({ page }) => {
    const res = await page.goto("/jeux/a/b");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  });
});

test("sans JavaScript, la page montre tous les jeux", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/jeux");
  await expect(main(page).locator("a.game-card")).not.toHaveCount(0);
  for (const slug of SLUGS) await expect(main(page).locator(`a[href="/jeux/${slug}"]`)).toBeVisible();
  await context.close();
});

test.describe("téléphone 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const slug of PLAYABLE) {
    test(`fiche ${slug} : bouton visible sans défiler`, async ({ page }) => {
      await page.goto(`/jeux/${slug}`);
      await expect(main(page).locator(".fiche-action .btn")).toBeInViewport({ ratio: 1 });
      expect(await overflows(page)).toBe(false);
    });
  }
});

test.describe("accessibilité, 320 px", () => {
  for (const path of ["/jeux", "/jeux/ghostline", "/jeux/tuer-hier", "/en/jeux", "/en/jeux/deep-sweep"]) {
    test(path, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await overflows(page)).toBe(false);
      expect(await wcagViolations(page)).toEqual([]);
    });
  }
});
