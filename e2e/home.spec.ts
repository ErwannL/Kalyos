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
    await expect(page.locator("main")).toHaveAttribute("data-render-mode", "lite");
    // Laisse le temps à la détection de se terminer, le mode doit rester lite.
    await page.waitForTimeout(500);
    await expect(page.locator("main")).toHaveAttribute("data-render-mode", "lite");
  } finally {
    await browser.close();
  }
});
