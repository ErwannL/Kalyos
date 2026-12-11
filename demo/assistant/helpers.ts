import { createHmac } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { expect, type Locator, type Page, type Request as PwRequest, type Response as PwResponse } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../../playwright.config";
import fixture from "../../src/lib/github/fixtures/release-published.json";

// Aides de la démo de l'assistant : rythme lisible par un humain (saisie visible, pauses de lecture), captures numérotées.
export const PORT = 3105; // doit rester celui de playwright.assistant-demo.config.ts
export const BASE_URL = `http://localhost:${PORT}`;
export const OUT = "demo/out/assistant/captures";
export const PLAYER_PASSWORD = "mot-de-passe-joueur-demo";
export const LATEST_VERSION = "2.7.0";

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith(".png")) rmSync(`${OUT}/${f}`); // pas de captures périmées

export const pause = (page: Page, ms = 900) => page.waitForTimeout(ms);

let n = 0;
/** Capture nommée « NN-nom.png » (fenêtre visible : le widget est fixe). L'ordre numérique suit le parcours. */
export async function shot(page: Page, name: string) {
  await pause(page, 600); // laisse finir les animations
  n += 1;
  await page.screenshot({ path: `${OUT}/${String(n).padStart(2, "0")}-${name}.png` });
}

export const launcher = (page: Page) => page.locator(".agent-launcher");
export const panel = (page: Page) => page.getByRole("dialog");
export const input = (page: Page) => page.locator(".agent-input");
export const answers = (page: Page) => page.locator(".agent-msg-assistant");

export async function openPanel(page: Page) {
  await launcher(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(input(page)).toBeFocused();
  await pause(page, 1200);
}

const isAgentCall = (url: string) => new URL(url).pathname.startsWith("/api/agent/");

/**
 * État du panneau au moment d'un échec, ajouté au message d'erreur. Le journal du job suffit alors à dire ce qui s'est passé
 * (réponse encore en cours, erreur affichée, requête refusée ou sans réponse, page quittée), sans avoir à ouvrir la vidéo.
 */
async function panelState(page: Page, answer: Locator, calls: string[]): Promise<string> {
  const read = <T>(value: Promise<T>, fallback: T | string) => value.catch(() => fallback);
  const text = String(await read(answer.innerText({ timeout: 1000 }), "(introuvable)"));
  return [
    `adresse : ${page.url()}`,
    `panneau visible : ${await read(panel(page).isVisible(), "?")}`,
    `messages affichés : ${await read(page.locator(".agent-msg").count(), "?")}`,
    `réponse en cours (data-streaming) : ${await read(answer.getAttribute("data-streaming", { timeout: 1000 }), "(introuvable)")}`,
    `texte de la réponse : ${JSON.stringify(text.slice(0, 400))}`,
    `mode de rendu de l'accueil : ${await read(page.locator(".cube-home").first().getAttribute("data-render-mode", { timeout: 1000 }), "(pas sur l'accueil)")}`,
    `appels à l'assistant : ${calls.length > 0 ? calls.join(" | ") : "aucune réponse reçue"}`,
  ].join("\n");
}

/** Saisie visible lettre par lettre, envoi, attente de la fin de la réponse (avis disponibles = réponse enregistrée), puis pause de lecture. */
export async function ask(page: Page, question: string, read = 2200): Promise<Locator> {
  const calls: string[] = [];
  const onResponse = (r: PwResponse) => {
    if (isAgentCall(r.url())) calls.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  };
  const onFailed = (r: PwRequest) => {
    if (isAgentCall(r.url())) calls.push(`échec ${r.method()} ${new URL(r.url()).pathname} (${r.failure()?.errorText ?? "?"})`);
  };
  page.on("response", onResponse);
  page.on("requestfailed", onFailed);
  try {
    const before = await answers(page).count();
    await input(page).click();
    await input(page).pressSequentially(question, { delay: 40 });
    await pause(page, 500);
    await input(page).press("Enter");
    const answer = answers(page).nth(before);
    try {
      await expect(answer).toBeVisible();
      await expect(answer.locator("[role='group'] button").first()).toBeVisible();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new Error(`${message}\n\nÉtat du panneau à l'échec (question « ${question} ») :\n${await panelState(page, answer, calls)}`, { cause: e });
    }
    await answer.scrollIntoViewIfNeeded();
    await pause(page, read);
    return answer;
  } finally {
    page.off("response", onResponse);
    page.off("requestfailed", onFailed);
  }
}

/** Remplit un champ en tapant, assez vite pour ne pas allonger la vidéo. */
export async function type(field: Locator, text: string) {
  await field.click();
  await field.pressSequentially(text, { delay: 25 });
}

export async function loginOwner(page: Page) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await type(page.getByLabel("Adresse e-mail"), "owner@e2e.test");
  await type(page.getByLabel("Mot de passe"), E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Prépare, hors vidéo : relie Lumiraw à un dépôt de test puis publie une release par le webhook signé (seul moyen d'en créer une). */
export async function publishLumirawRelease(page: Page) {
  const repo = "demo-studio/lumiraw-assistant";
  await loginOwner(page);
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: "Éditer Lumiraw" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Repo GitHub/).fill(repo);
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  const now = new Date().toISOString();
  const body = JSON.stringify({
    ...fixture,
    repository: { ...fixture.repository, name: "lumiraw-assistant", full_name: repo },
    release: {
      ...fixture.release,
      id: 200039888,
      tag_name: `v${LATEST_VERSION}`,
      name: `Lumiraw ${LATEST_VERSION}`,
      html_url: `https://github.com/${repo}/releases/tag/v${LATEST_VERSION}`,
      body: "## Nouveautés\n\n- Nouveau biome\n- Correctif de sauvegarde",
      created_at: now,
      published_at: now,
    },
  });
  const sig = "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex");
  const res = await page.request.post("/api/webhooks/github", {
    data: body,
    headers: { "Content-Type": "application/json", "X-GitHub-Event": "release", "X-Hub-Signature-256": sig },
  });
  expect(res.status()).toBe(200);
}
