import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const tag = Date.now().toString(36);

async function wcagViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
}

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

const EN_PAGES = [
  "/en",
  "/en/studio",
  "/en/presse",
  "/en/jeux",
  "/en/jeux/ghostline",
  "/en/mentions-legales",
  "/en/confidentialite",
  "/en/compte/connexion",
  "/en/compte/inscription",
  "/en/page-inexistante",
];

test.describe("/en : site public en anglais", () => {
  test("accueil : interface en anglais, <html lang>, navigation et URL préfixées", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page).toHaveTitle(/Kalyos/);
    await expect(page.getByRole("heading", { level: 1, name: "Kalyos" })).toBeVisible();
    await expect(page.getByText("Independent video game studio.")).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(nav.getByRole("link", { name: "Press" })).toHaveAttribute("href", "/en/presse");
    await expect(nav.getByRole("link", { name: "Games" })).toHaveAttribute("href", "/en/jeux");
    await expect(nav.getByRole("link", { name: "My account" })).toHaveAttribute("href", "/en/compte");
    await expect(page.getByRole("heading", { name: "The studio newsletter" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Skip to main content" })).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Legal notice" })).toHaveAttribute(
      "href",
      "/en/mentions-legales",
    );
    // Contenu saisi dans l'admin : non traduit, signalé.
    await expect(page.getByText("Content available in French only.").first()).toBeVisible();
    // hreflang : fr, en et x-default.
    const alternates = await page.locator("link[rel='alternate'][hreflang]").evaluateAll((els) =>
      els.map((e) => `${e.getAttribute("hreflang")} ${new URL((e as HTMLLinkElement).href).pathname}`),
    );
    expect(alternates.sort()).toEqual(["en /en", "fr /", "x-default /"]);
  });

  test("le français reste à la racine, sans changement d'URL, <html lang=fr> et hreflang", async ({ page }) => {
    await page.goto("/presse");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("heading", { level: 1, name: "Presse" })).toBeVisible();
    const alternates = await page.locator("link[rel='alternate'][hreflang]").evaluateAll((els) =>
      els.map((e) => `${e.getAttribute("hreflang")} ${new URL((e as HTMLLinkElement).href).pathname}`),
    );
    expect(alternates.sort()).toEqual(["en /en/presse", "fr /presse", "x-default /presse"]);
    await expect(page.getByText("Contenu disponible en français uniquement.")).toHaveCount(0);
  });

  test("sélecteur de langue : bascule d'une page à l'autre et mémorise le choix dans un cookie fonctionnel", async ({ page, context }) => {
    await page.goto("/presse");
    await page.waitForLoadState("networkidle");
    const toEn = page.getByTestId("language-switcher");
    await expect(toEn).toHaveText("English");
    await expect(toEn).toHaveAttribute("href", "/en/presse");
    await expect(toEn).toHaveAttribute("hreflang", "en");
    await toEn.click();
    await expect(page).toHaveURL(/\/en\/presse$/);
    await expect(page.getByRole("heading", { level: 1, name: "Press" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    const cookie = (await context.cookies()).find((c) => c.name === "kalyos_lang");
    expect(cookie?.value).toBe("en");
    expect(cookie?.httpOnly).toBe(false); // préférence, pas une session
    expect(cookie?.sameSite).toBe("Lax");

    const toFr = page.getByTestId("language-switcher");
    await expect(toFr).toHaveText("Français");
    await expect(toFr).toHaveAttribute("href", "/presse");
    await toFr.click();
    await expect(page).toHaveURL(/\/presse$/);
    await expect(page.getByRole("heading", { level: 1, name: "Presse" })).toBeVisible();
    expect((await context.cookies()).find((c) => c.name === "kalyos_lang")?.value).toBe("fr");
  });

  test("/en/admin renvoie vers l'admin français, sans sélecteur de langue", async ({ page, request }) => {
    const res = await request.get("/en/admin/connexion", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers().location!, "http://x").pathname).toBe("/admin/connexion");
    await page.goto("/admin/connexion");
    await expect(page.getByTestId("language-switcher")).toHaveCount(0);
  });

  test("textes légaux : français seulement, /en/... affiche l'original avec un avis et un lien vers la page française", async ({ page }) => {
    await page.goto("/en/confidentialite");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByText("Legal texts are available in French only.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open the French page" })).toHaveAttribute("href", "/confidentialite");
    await expect(page.locator("article [lang='fr']").first()).toContainText("Politique de confidentialité");
    await expect(page.locator("link[rel='canonical']")).toHaveAttribute("href", /\/confidentialite$/);
  });

  test("page introuvable en anglais", async ({ page }) => {
    const res = await page.goto("/en/page-inexistante");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/en");
  });

  test("préinscription et newsletter en anglais : formulaire, consentement anglais, confirmation", async ({ page }) => {
    await page.goto("/en");
    await page.waitForLoadState("networkidle");
    await page.getByRole("textbox", { name: "Email address" }).fill(`en-${tag}@e2e.test`);
    await page.getByLabel(/I agree to receive the Kalyos studio newsletter/).check();
    await page.getByRole("button", { name: "Subscribe to the newsletter" }).click();
    await expect(page.getByText("Thank you! If this address can be subscribed")).toBeVisible();
  });

  test("compte joueur en anglais : inscription, redirections /en, erreurs et déconnexion", async ({ page }) => {
    await page.goto("/en/compte");
    await expect(page).toHaveURL(/\/en\/compte\/connexion$/);
    await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Email address").fill(`nobody-${tag}@e2e.test`);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.locator("p[role=alert]")).toHaveText("Incorrect credentials.");

    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/en\/compte\/inscription$/);
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Email address", { exact: true }).fill(`en-acc-${tag}@e2e.test`);
    await page.getByLabel("Username", { exact: true }).fill(`En_${tag}`.slice(0, 20));
    await page.getByLabel("Password (at least 12 characters)").fill("mot-de-passe-joueur-e2e");
    await page.getByLabel(/privacy policy/).check();
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(page).toHaveURL(/\/en\/compte$/);
    await expect(page.getByRole("heading", { level: 1, name: "My account" })).toBeVisible();
    await expect(page.getByText("No linked games yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Subscribe: Studio newsletter" })).toBeVisible();
    expect(await wcagViolations(page)).toEqual([]);
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/en\/compte\/connexion$/);
  });
});

test.describe("suggestion de langue (Accept-Language, première visite)", () => {
  test.use({ locale: "en-US" });

  test("propose l'anglais sans rediriger, mémorise « non merci », ne revient pas", async ({ page, context }) => {
    const res = await page.goto("/presse");
    expect(res?.url()).toMatch(/\/presse$/); // jamais de redirection forcée
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    const banner = page.getByTestId("lang-suggestion");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("This site is also available in English.");
    await expect(banner).toHaveAttribute("lang", "en");
    await page.waitForLoadState("networkidle");
    await banner.getByRole("button", { name: "No thanks" }).click();
    await expect(banner).toBeHidden();
    expect((await context.cookies()).find((c) => c.name === "kalyos_lang")?.value).toBe("fr");
    await page.reload();
    await expect(page.getByTestId("lang-suggestion")).toHaveCount(0);
  });

  test("accepter la suggestion mène à /en et mémorise l'anglais", async ({ page, context }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.getByTestId("lang-suggestion").getByRole("link", { name: "Switch to English" }).click();
    await expect(page).toHaveURL(/\/en$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect((await context.cookies()).find((c) => c.name === "kalyos_lang")?.value).toBe("en");
    await expect(page.getByTestId("lang-suggestion")).toHaveCount(0);
  });

  test("un navigateur français n'a aucune suggestion sur la page française", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, locale: "fr-FR" });
    const page = await context.newPage();
    await page.goto("/presse");
    await expect(page.getByTestId("lang-suggestion")).toHaveCount(0);
    // Sur /en, il se voit proposer le français (en français).
    await page.goto("/en/presse");
    await expect(page.getByTestId("lang-suggestion")).toContainText("Ce site est aussi disponible en français.");
    await context.close();
  });
});

test.describe("accessibilité et CSP sur /en", () => {
  for (const path of EN_PAGES) {
    test(`axe WCAG 2 A/AA ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await wcagViolations(page)).toEqual([]);
    });
  }

  test("accueil /en avec prefers-reduced-motion : axe sans violation", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("[data-render-mode='lite']")).toBeVisible();
    expect(await wcagViolations(page)).toEqual([]);
  });

  test("avec suggestion de langue affichée : axe sans violation", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, locale: "en-US" });
    const page = await context.newPage();
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("lang-suggestion")).toBeVisible();
    expect(await wcagViolations(page)).toEqual([]);
    await context.close();
  });

  for (const path of ["/en", "/en/jeux", "/en/jeux/ghostline", "/en/presse", "/en/studio", "/en/compte/inscription"]) {
    test(`0 violation CSP sur ${path}`, async ({ page }) => {
      const v = await watchCsp(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(v, `violations CSP sur ${path}`).toEqual([]);
    });
  }

  test("l'en-tête CSP de /en porte un nonce propre à la requête, appliqué aux scripts", async ({ request }) => {
    const nonces: string[] = [];
    for (let i = 0; i < 2; i++) {
      const res = await request.get("/en/studio");
      expect(res.status()).toBe(200);
      const csp = res.headers()["content-security-policy"] ?? "";
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("'strict-dynamic'");
      const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
      expect(nonce).toBeTruthy();
      expect(res.headers()["x-nonce"]).toBe(nonce);
      expect(await res.text()).toContain(`nonce="${nonce}"`);
      nonces.push(nonce as string);
    }
    expect(new Set(nonces).size).toBe(2);
  });

  test("le client ne peut pas imposer la langue par en-tête", async ({ request }) => {
    const res = await request.get("/studio", { headers: { "x-lang": "en", "x-path": "/admin" } });
    expect(await res.text()).toContain('<html lang="fr"');
  });

  for (const headers of [{ "next-router-prefetch": "1" }, { purpose: "prefetch" }] as Record<string, string>[]) {
    test(`préchargement (${Object.keys(headers)[0]}) : x-lang, x-path et x-nonce du client sont écrasés, CSP présente`, async ({ request }) => {
      const res = await request.get("/presse", { headers: { ...headers, "x-lang": "en", "x-path": "/admin", "x-nonce": "forge" } });
      expect(await res.text()).toContain('<html lang="fr"');
      const csp = res.headers()["content-security-policy"] ?? "";
      expect(csp).toContain("default-src 'self'");
      const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
      expect(nonce).toBeTruthy();
      expect(nonce).not.toBe("forge");
      // Et /en est réécrit aussi en préchargement.
      const en = await request.get("/en/presse", { headers });
      expect(en.status()).toBe(200);
      expect(await en.text()).toContain('<html lang="en"');
      expect(en.headers()["content-security-policy"]).toContain("'strict-dynamic'");
    });
  }
});
