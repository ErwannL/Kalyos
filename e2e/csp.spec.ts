import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

/** Écoute les violations CSP (console Chromium et événement securitypolicyviolation) sur une page. */
async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (m.text().includes("Content Security Policy")) violations.push(m.text());
  });
  await page.exposeFunction("__cspViolation", (d: string) => violations.push(d));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __cspViolation: (d: string) => void }).__cspViolation(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return violations;
}

async function visit(page: Page, path: string, violations: string[]) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  expect(violations, `violations CSP sur ${path}`).toEqual([]);
}

test("accueil (3D si WebGL, sinon léger) : 0 violation CSP", async ({ page }) => {
  const v = await watchCsp(page);
  await visit(page, "/", v);
  await expect(page.locator("[data-render-ready='true']")).toBeVisible();
});

test("accueil en mode dégradé (reduced motion) : 0 violation CSP", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const v = await watchCsp(page);
  await visit(page, "/", v);
  await expect(page.locator("[data-render-mode='lite']")).toBeVisible();
});

test("page jeu : 0 violation CSP", async ({ page }) => {
  const v = await watchCsp(page);
  await page.goto("/jeux");
  const href = await page.locator("a[href^='/jeux/']").first().getAttribute("href");
  expect(href).toBeTruthy();
  await visit(page, href!, v);
});

test("connexion admin et tableau de bord : 0 violation CSP", async ({ page }) => {
  const v = await watchCsp(page);
  await visit(page, "/admin/connexion", v);
  await page.getByLabel("Adresse e-mail").fill("owner@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("block-players")).toBeVisible();
  expect(v, "violations CSP sur /admin").toEqual([]);
});

test("l'en-tête CSP est présent, avec un nonce différent à chaque requête", async ({ request }) => {
  const nonces: string[] = [];
  for (let i = 0; i < 3; i++) {
    const res = await request.get("/studio");
    const csp = res.headers()["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(res.headers()["x-nonce"]).toBe(nonce);
    expect(await res.text()).toContain(`nonce="${nonce}"`);
    nonces.push(nonce as string);
  }
  expect(new Set(nonces).size).toBe(3);
  // Routes machine-à-machine : pas de CSP, en-têtes existants conservés.
  const api = await request.get("/api/v1/games");
  expect(api.headers()["content-security-policy"]).toBeUndefined();
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
});
