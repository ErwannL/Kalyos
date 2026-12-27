import { createHmac } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { expect, type Browser, type Page } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../../playwright.config";
import fixture from "../../src/lib/github/fixtures/release-published.json";
import { getDictionary } from "../../src/i18n";

/**
 * Outils de la démo filmée du chapitre 3 : première connexion, connexion après une nouveauté, visite admin, et la même visite sur mobile.
 * Une vidéo par test (Playwright), plus des captures nommées dans demo/onboarding/out/. Données de démonstration uniquement :
 * le jeu « Lanterne » est fictif, la release arrive par un webhook GitHub signé en local, le lien Discord est factice.
 */
export const fr = getDictionary("fr");
export const o = fr.onboarding;
export const a = fr.admin;
export const OUT = "demo/onboarding/out";
mkdirSync(OUT, { recursive: true });

/** Vide les captures des séries données (« NN-<série>-… .png ») avant de les rejouer. */
export function clearShots(...series: string[]) {
  for (const f of readdirSync(OUT)) if (f.endsWith(".png") && series.some((p) => f.includes(`-${p}-`))) rmSync(`${OUT}/${f}`);
}

export const tag = Date.now().toString(36);
export const PLAYER = { login: `Lina_${tag}`.slice(0, 20), email: `lina-${tag}@demo.test`, password: "mot-de-passe-joueur-demo" };
export const GAME = { name: "Lanterne", slug: `lanterne-${tag}`, repo: `demo/lanterne-${tag}` };
export const READ_MS = 2600; // temps de lecture d'une carte dans la vidéo

let n = 0;
export async function shot(page: Page, name: string) {
  await page.waitForTimeout(500);
  n += 1;
  await page.screenshot({ path: `${OUT}/${String(n).padStart(2, "0")}-${name}.png` });
}

/** Sous-titre de la vidéo (en bas, ou en haut quand la feuille mobile occupe le bas), dessiné dans la page filmée (perdu à chaque navigation : on le repose). */
export async function say(page: Page, text: string, place: "top" | "bottom" = "bottom") {
  await page.evaluate(([t, where]) => {
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.setAttribute("aria-hidden", "true");
      Object.assign(el.style, {
        position: "fixed",
        left: "16px",
        zIndex: "2147483647",
        maxWidth: "520px",
        padding: "8px 12px",
        background: "#FF4A1C",
        color: "#0F0E0C",
        font: "600 15px/1.35 'JetBrains Mono', monospace",
        pointerEvents: "none",
      });
      document.body.appendChild(el);
    }
    el.style.top = where === "top" ? "16px" : "";
    el.style.bottom = where === "top" ? "" : "16px";
    el.style.right = where === "top" ? "16px" : "";
    el.textContent = t;
  }, [text, place] as const);
}

export const dialog = (page: Page) => page.getByTestId("tour-dialog");

export async function tourOn(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "kalyos_tour", value: "on", url: baseURL }]);
}

export async function adminLogin(page: Page, email: string, password = E2E_PASSWORD) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.common.emailAddress).fill(email);
  await page.getByLabel(a.common.password).fill(password);
  await page.getByRole("button", { name: a.login.submit }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

export async function playerLogin(page: Page) {
  await page.goto("/compte/connexion");
  await page.getByLabel("Adresse e-mail ou pseudo", { exact: true }).fill(PLAYER.login);
  await page.getByLabel("Mot de passe").fill(PLAYER.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/compte$/);
}

/** Publie une release du jeu de démo par le webhook GitHub (signé avec le secret de test). */
export async function publishRelease(page: Page, tagName: string, id: number) {
  const now = new Date().toISOString();
  const body = JSON.stringify({
    ...fixture,
    action: "published",
    repository: { ...fixture.repository, full_name: GAME.repo, name: GAME.repo.split("/")[1] },
    release: { ...fixture.release, id, tag_name: tagName, name: `${GAME.name} ${tagName.slice(1)}`, created_at: now, published_at: now },
  });
  const res = await page.request.post("/api/webhooks/github", {
    data: body,
    headers: {
      "Content-Type": "application/json",
      "X-GitHub-Event": "release",
      "X-Hub-Signature-256": "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex"),
    },
  });
  expect(res.status()).toBe(200);
}

/** Hors vidéo : le studio publie un jeu sorti (Lanterne, v1.0.0), pour que la visite ait un jeu à détailler. */
export async function seedReleasedGame(browser: Browser, baseURL: string) {
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await adminLogin(page, "owner@e2e.test");
  await page.goto("/admin/jeux/nouveau");
  await page.getByLabel(a.common.name, { exact: true }).fill(GAME.name);
  await page.getByLabel(a.games.form.slug).fill(GAME.slug);
  await page.getByLabel(a.games.form.pitch).fill("Un jeu d'exploration nocturne où chaque lumière allumée ouvre un chemin.");
  await page.getByLabel(a.games.form.genre).fill("Exploration");
  await page.getByLabel(a.common.status, { exact: true }).selectOption("sorti");
  await page.getByLabel(/^Repo GitHub/).fill(GAME.repo);
  await page.getByLabel(a.games.form.folder, { exact: true }).selectOption({ label: "Jeux de voitures" }); // l'accueil est plein (6 éléments)
  await page.getByLabel(a.games.form.published, { exact: true }).check();
  await page.getByRole("button", { name: a.games.form.create }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await publishRelease(page, "v1.0.0", 910001);
  await ctx.close();
}

/** Lit chaque carte (temps de lecture, capture), puis passe à la suivante, jusqu'à la dernière. */
export async function walk(page: Page, prefix: string, captions: Record<string, string> = {}, max = 16) {
  for (let i = 0; i < max; i++) {
    const id = (await dialog(page).getAttribute("data-step-id")) ?? "?";
    if (captions[id]) await say(page, captions[id]);
    await page.waitForTimeout(READ_MS);
    await shot(page, `${prefix}-${id}`);
    const finish = dialog(page).getByRole("button", { name: o.ui.finish });
    if (await finish.isVisible()) return finish;
    // Alterne clavier et souris, comme un vrai visiteur.
    if (i % 2 === 0) await page.keyboard.press("ArrowRight");
    else await dialog(page).getByRole("button", { name: o.ui.next, exact: true }).click();
    await expect(dialog(page)).not.toHaveAttribute("data-step-id", id);
    await expect(dialog(page)).toHaveAttribute("data-ready", "true");
  }
  throw new Error("visite trop longue");
}

