import { chromium, expect, test } from "@playwright/test";
import { existsSync } from "node:fs";

const localChromium = "/opt/pw-browsers/chromium";

test("la page d'accueil charge avec le titre Kalyos", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Kalyos/);
  await expect(page.getByRole("heading", { level: 1, name: "Kalyos" })).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("data-render-mode", /^(3d|lite)$/);
});

test("sans WebGL, le mode est lite", async ({ baseURL }) => {
  const browser = await chromium.launch({
    executablePath: existsSync(localChromium) ? localChromium : undefined,
    args: ["--disable-webgl", "--disable-3d-apis"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(baseURL ?? "http://localhost:3100");
    const main = page.locator("main");
    await expect(main).toHaveAttribute("data-render-ready", "true");
    await expect(main).toHaveAttribute("data-render-mode", "lite");
    const webglAvailable = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
    });
    expect(webglAvailable).toBe(false);
  } finally {
    await browser.close();
  }
});
