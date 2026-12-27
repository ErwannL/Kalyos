import { chromium, devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

const localChromium = "/opt/pw-browsers/chromium";
const BASE = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
/** Rendu WebGL logiciel : disponible dans Chromium headless sans GPU. */
const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

let browser: Browser;
test.beforeAll(async () => {
  browser = await chromium.launch({ executablePath: existsSync(localChromium) ? localChromium : undefined, args: GL_ARGS });
});
test.afterAll(async () => {
  await browser.close();
});

let ctx: BrowserContext;
async function open(mobile: boolean, path: string): Promise<Page> {
  ctx = await browser.newContext(mobile ? { ...devices["iPhone 13"], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(BASE + path);
  await page.waitForLoadState("networkidle");
  return page;
}
test.afterEach(async () => {
  await ctx?.close();
});

/** Finition mobile : pas de défilement horizontal, cibles tactiles ≥ 44 px, focus clavier visible. */
const PAGES = ["/", "/?render=lite", "/studio", "/presse", "/en", "/compte/inscription", "/admin/connexion"];


test.describe("mobile (iPhone 13)", () => {
  for (const path of PAGES) {
    test(`pas de défilement horizontal : ${path}`, async () => {
      const page = await open(true, path);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }

  test("accueil dégradé : liens, boutons et cases font au moins 44 px", async () => {
    const page = await open(true, "/?render=lite");
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("a[href], button, .subscribe-check")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          const s = getComputedStyle(e);
          return r.width > 0 && s.visibility !== "hidden" && s.display !== "inline" && r.height < 43.5;
        })
        .map((e) => `${e.tagName} ${(e.textContent ?? "").trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
    );
    expect(small).toEqual([]);
  });

  test("accueil 3D : les points du cube ont une cible de 44 px", async () => {
    const page = await open(true, "/?render=3d");
    const dots = page.locator(".cube-dot");
    test.skip((await dots.count()) === 0, "WebGL indisponible : mode dégradé");
    for (const box of await dots.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
});

/** Scène intérieure du cube : les projets sont peints dans la 3D, le bandeau est du HTML posé dessus. Rien ne doit se recouvrir. */
test.describe("accueil 3D sur téléphone : aucun texte par-dessus un autre", () => {
  type Rect = { x: number; y: number; width: number; height: number };
  const overlaps = (a: Rect, b: Rect) =>
    a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
  const grid = (page: Page) =>
    page.locator(".cube-canvas").evaluate((el): Rect => {
      const [x = 0, y = 0, width = 0, height = 0] = (el.dataset.panels ?? "").split(" ").map(Number);
      return { x, y, width, height };
    });
  async function inside(page: Page) {
    await page.evaluate(() => {
      const track = document.querySelector<HTMLElement>(".cube-track")!;
      window.scrollTo(0, track.getBoundingClientRect().top + window.scrollY + track.offsetHeight - window.innerHeight);
    });
    await expect(page.locator(".cube-home")).toHaveAttribute("data-cube-inside", "true");
  }
  async function expectClear(page: Page, viewport: { width: number; height: number }, minWidth = 0.5) {
    const panels = await grid(page);
    expect(panels.width).toBeGreaterThan(viewport.width * minWidth);
    expect(panels.x).toBeGreaterThanOrEqual(0);
    expect(panels.x + panels.width).toBeLessThanOrEqual(viewport.width);
    const caption = (await page.locator(".cube-caption--inside").boundingBox())!;
    for (const selector of [".cube-wordmark", ".cube-counter", ".cube-level", ".cube-dots", ".cube-bar", ".cube-caption--inside", ".agent-launcher"]) {
      const target = page.locator(selector);
      if ((await target.count()) === 0) continue;
      const box = await target.first().boundingBox();
      if (!box) continue; // masqué à cette taille
      expect(overlaps(panels, box), `${selector} recouvre les projets`).toBe(false);
      if (selector !== ".cube-caption--inside") expect(overlaps(caption, box), `${selector} recouvre la légende`).toBe(false);
    }
  }

  for (const [viewport, query] of [
    [{ width: 320, height: 568 }, ""],
    [{ width: 390, height: 664 }, ""],
    [{ width: 390, height: 844 }, "&dossier=jeux-de-voitures"],
    [{ width: 320, height: 568 }, "&dossier=jeux-de-voitures"],
    [{ width: 740, height: 360 }, ""],
  ] as const) {
    test(`${viewport.width} × ${viewport.height}${query ? ", dans un dossier" : ""}`, async () => {
      ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/?render=3d${query}`);
      await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-ready", "true");
      test.skip((await page.locator(".cube-canvas canvas").count()) === 0 && (await page.locator(".cube-track").count()) === 0, "WebGL indisponible");
      await expect(page.locator(".cube-canvas")).toHaveAttribute("data-panels", /\d/);
      await inside(page);
      // Deux cartes empilées dans un dossier : la grille est plus étroite.
      await expectClear(page, viewport, query ? 0.4 : 0.5);
    });
  }

  test("téléphone tourné : la grille se refait, et toucher une carte ouvre sa fiche", async () => {
    ctx = await browser.newContext({ viewport: { width: 740, height: 360 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.route("**/jeux/ascendrya**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Fiche</title>" }));
    await page.goto(`${BASE}/?render=3d`);
    await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-ready", "true");
    test.skip((await page.locator(".cube-track").count()) === 0, "WebGL indisponible");
    await expect(page.locator(".cube-canvas")).toHaveAttribute("data-panels", /\d/);
    const lying = await grid(page);
    const viewport = { width: 390, height: 664 };
    await page.setViewportSize(viewport);
    await expect.poll(async () => (await grid(page)).width).toBeLessThan(lying.width);
    await inside(page);
    await expectClear(page, viewport);
    // Le zoom doit être terminé pour que les cartes répondent : on touche la première jusqu'à l'ouverture de sa fiche.
    const panels = await grid(page);
    await expect(async () => {
      await page.touchscreen.tap(panels.x + 30, panels.y + 30);
      await page.waitForURL("**/jeux/ascendrya", { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
  });
});

test.describe("focus clavier visible", () => {
    async function focusOutline(page: Page) {
    return page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const s = getComputedStyle(el);
      return { tag: el.tagName, matches: el.matches(":focus-visible"), width: parseFloat(s.outlineWidth), style: s.outlineStyle };
    });
  }

  test("la navigation principale montre un contour au Tab", async () => {
    const page = await open(false, "/?render=lite");
    await page.keyboard.press("Tab"); // lien d'évitement
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      const o = await focusOutline(page);
      expect(o.matches).toBe(true);
      expect(o.style).not.toBe("none");
      expect(o.width).toBeGreaterThanOrEqual(2);
    }
  });

  test("les contrôles du cube sont atteignables au clavier avec un focus visible", async () => {
    const page = await open(false, "/?render=3d");
    const dots = page.locator(".cube-dot");
    test.skip((await dots.count()) === 0, "WebGL indisponible : mode dégradé");
    await dots.first().focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    const o = await focusOutline(page);
    expect(o.matches).toBe(true);
    expect(o.style).not.toBe("none");
    expect(o.width).toBeGreaterThanOrEqual(2);
  });
});
