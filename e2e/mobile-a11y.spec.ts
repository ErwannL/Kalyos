import { chromium, devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

const localChromium = "/opt/pw-browsers/chromium";
const BASE = "http://localhost:3100";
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
const PAGES = ["/", "/?render=lite", "/studio", "/jeux/ascendrya", "/en", "/compte/inscription", "/admin/connexion"];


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
