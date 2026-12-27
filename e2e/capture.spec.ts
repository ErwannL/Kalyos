import { chromium, expect, test } from "@playwright/test";
import { existsSync } from "node:fs";

const localChromium = "/opt/pw-browsers/chromium";
const BASE = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

// Mode capture (vidéos, src/lib/capture.ts) : actif seulement avec E2E_TEST_ROUTES=1 (ce serveur e2e) ET ?capture=1.
// L'absence en production est couverte par les tests unitaires (captureEnabled, CaptureBridge enabled=false).
test.describe("Mode capture déterministe", () => {
  test("sans ?capture=1 : rien n'est exposé et les transitions restent actives", async ({ page }) => {
    await page.goto("/studio");
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-capture", /.+/);
    expect(await page.evaluate(() => typeof (window as unknown as { __kalyosSetTime?: unknown }).__kalyosSetTime)).toBe("undefined");
  });

  test("?capture=1 : animations figées, __kalyosSetTime exposé, choix gardé en naviguant", async ({ page }) => {
    await page.goto("/?render=lite&capture=1");
    await expect(page.locator("html")).toHaveAttribute("data-capture", "1");
    expect(await page.evaluate(() => typeof (window as unknown as { __kalyosSetTime?: unknown }).__kalyosSetTime)).toBe("function");
    const frozen = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector(".btn") ?? document.body);
      return { transition: cs.transitionDuration, animation: cs.animationName };
    });
    expect(frozen.transition).toMatch(/^0s(, 0s)*$/);
    expect(frozen.animation).toBe("none");
    // Rechargement sans paramètre dans le même onglet : le mode reste actif (sessionStorage).
    await page.goto("/studio");
    await expect(page.locator("html")).toHaveAttribute("data-capture", "1");
  });

  test("cube : setTime dessine une image déterministe, setCube pose le cube sans scroll", async () => {
    const browser = await chromium.launch({ executablePath: existsSync(localChromium) ? localChromium : undefined, args: GL_ARGS });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await page.goto(`${BASE}/?render=3d&capture=1`);
      const home = page.locator("[data-render-mode]");
      await expect(home).toHaveAttribute("data-render-ready", "true");
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      await expect(page.locator("canvas")).toHaveCount(1);
      const draw = async (cube: { pos?: number; zoom?: number; mx?: number; my?: number }, t: number) => {
        await page.evaluate(
          ([c, time]) =>
            new Promise<void>((resolve) => {
              const w = window as unknown as { __kalyosCapture: { setCube: (o: unknown) => void }; __kalyosSetTime: (t: number) => void };
              w.__kalyosCapture.setCube(c);
              w.__kalyosSetTime(time);
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            }),
          [cube, t] as const,
        );
        return page.locator(".cube-canvas").screenshot();
      };
      const a1 = await draw({ pos: 1.5, zoom: 0, mx: 0.3, my: 0 }, 1);
      const b = await draw({ pos: 2.5, zoom: 0, mx: 0.3, my: 0 }, 2);
      const a2 = await draw({ pos: 1.5, zoom: 0, mx: 0.3, my: 0 }, 3);
      expect(a1.equals(a2)).toBe(true); // même pose, même image, quel que soit le temps écoulé
      expect(a1.equals(b)).toBe(false); // une autre pose change l'image
    } finally {
      await browser.close();
    }
  });
});
