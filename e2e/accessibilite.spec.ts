import AxeBuilder from "@axe-core/playwright";
import { chromium, expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { E2E_PASSWORD } from "../playwright.config";

const localChromium = "/opt/pw-browsers/chromium";

const PUBLIC_PAGES = [
  "/",
  "/studio",
  "/presse",
  "/jeux",
  "/jeux/ascendrya",
  "/jeux/projet-2",
  "/confidentialite",
  "/mentions-legales",
  "/compte/connexion",
  "/compte/inscription",
  "/admin/connexion",
];

const ADMIN_PAGES = [
  "/admin",
  "/admin/jeux",
  "/admin/jeux/nouveau",
  "/admin/pages",
  "/admin/medias",
  "/admin/presse",
  "/admin/utilisateurs",
  "/admin/crashs",
  "/admin/abonnements",
  "/admin/bugs",
  "/admin/journal",
  "/admin/localize",
  "/admin/ascendrya",
];

async function wcagViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n").slice(0, 2).join(" ")}`),
  }));
}

async function loginAdmin(page: Page) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle"); // formulaire hydraté avant l'envoi
  await page.getByLabel("Adresse e-mail").fill("owner@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test.describe("accessibilité WCAG 2 A/AA (axe)", () => {
  for (const path of PUBLIC_PAGES) {
    test(`public ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await wcagViolations(page)).toEqual([]);
    });
  }

  test("accueil avec prefers-reduced-motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect(await wcagViolations(page)).toEqual([]);
  });

  test("admin connecté (toutes les pages principales)", async ({ page }) => {
    await loginAdmin(page);
    const failures: Record<string, unknown> = {};
    for (const path of ADMIN_PAGES) {
      const res = await page.goto(path, { waitUntil: "load" });
      expect(res?.status(), path).toBeLessThan(400);
      await expect(page.locator("main h1").first()).toBeVisible();
      const v = await wcagViolations(page);
      if (v.length) failures[path] = v;
    }
    expect(failures).toEqual({});
  });
});

test.describe("mobile 375×812 : pas de débordement horizontal", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  for (const path of ["/", "/studio", "/presse", "/jeux", "/jeux/ascendrya", "/compte/connexion"]) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    });
  }
});

test("clavier : Tab atteint les liens de navigation et le formulaire de newsletter, avec un focus visible", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const reached = new Set<string>();
  const wanted = ["Accueil", "Studio", "Jeux", "Mon compte", "Adresse e-mail", "consent", "M'inscrire à la newsletter"];
  for (let i = 0; i < 60 && reached.size < wanted.length; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const visible =
        (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== "none" && cs.boxShadow !== "");
      const label =
        el.getAttribute("aria-label") ??
        (el instanceof HTMLInputElement && el.type === "checkbox" ? "consent" : null) ??
        (el instanceof HTMLInputElement ? (document.querySelector(`label[for="${el.id}"]`)?.textContent ?? "") : null) ??
        el.textContent ??
        "";
      return { label: label.trim(), tag: el.tagName, visible };
    });
    if (!info) continue;
    // Tout élément atteint au clavier doit montrer un indicateur de focus.
    expect(info.visible, `focus invisible sur « ${info.label} »`).toBe(true);
    for (const w of wanted) if (info.label.startsWith(w) || info.label === w) reached.add(w);
  }
  expect([...reached].sort()).toEqual([...wanted].sort());
});

test("sans WebGL et avec prefers-reduced-motion : le site reste utilisable", async ({ baseURL }) => {
  const browser = await chromium.launch({
    executablePath: existsSync(localChromium) ? localChromium : undefined,
    args: ["--disable-webgl", "--disable-3d-apis"],
  });
  try {
    const context = await browser.newContext({ baseURL, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const hero = page.locator("[data-render-mode]");
    await expect(hero).toHaveAttribute("data-render-ready", "true");
    await expect(hero).toHaveAttribute("data-render-mode", "lite");
    await expect(page.locator("canvas")).toHaveCount(0);
    // Le contenu est visible immédiatement (pas d'animation d'apparition qui le masquerait).
    await expect(page.getByRole("heading", { level: 1, name: "Kalyos" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ascendrya/ }).first()).toBeVisible();
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);

    // Parcours : navigation, fiche d'un jeu, formulaire de newsletter utilisable.
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Jeux" }).click();
    await expect(page).toHaveURL(/\/jeux$/);
    await page.getByRole("link", { name: /Ascendrya/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Ascendrya" })).toBeVisible();
    await page.goto("/");
    const email = page.getByRole("textbox", { name: "Adresse e-mail" });
    await email.fill("recette@exemple.test");
    await expect(email).toHaveValue("recette@exemple.test");
    await expect(page.getByRole("button", { name: "M'inscrire à la newsletter" })).toBeEnabled();

    expect(await wcagViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
