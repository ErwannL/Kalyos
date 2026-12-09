import { createHmac } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../../playwright.config";
import fixture from "../../src/lib/github/fixtures/release-published.json";
import { getDictionary } from "../../src/i18n";

const a = getDictionary("fr").admin;

export const WEBHOOK_URL = "/api/webhooks/github";

export async function adminLogin(page: Page): Promise<void> {
  await page.goto("/admin/connexion?capture=1");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.common.emailAddress).fill("owner@e2e.test");
  await page.getByLabel(a.common.password).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: a.login.submit }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Corps et signature d'une release GitHub simulée (mêmes données que l'e2e, notes de version propres). */
export function signedRelease(tag: string, notes: string[], id: number) {
  const now = new Date().toISOString();
  const body = JSON.stringify({
    ...fixture,
    release: {
      ...fixture.release,
      id,
      tag_name: tag,
      name: `Ascendrya ${tag.replace(/^v/, "")}`,
      html_url: `https://github.com/ErwannL/idleproject/releases/tag/${tag}`,
      created_at: now,
      published_at: now,
      body: `## Nouveautés\n\n${notes.map((n) => `- ${n}`).join("\n")}`,
    },
  });
  const signature = "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex");
  return { body, signature };
}

export async function postRelease(page: Page, tag: string, notes: string[], id: number): Promise<number> {
  const { body, signature } = signedRelease(tag, notes, id);
  const res = await page.request.post(WEBHOOK_URL, {
    data: body,
    headers: { "Content-Type": "application/json", "X-GitHub-Event": "release", "X-Hub-Signature-256": signature },
  });
  return res.status();
}

/** Hors image : relie Ascendrya à son repo, puis envoie une première release (mock GitHub) : la page du jeu a un changelog. */
export async function seedChangelog(baseURL: string, browser: Browser): Promise<void> {
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await adminLogin(page);
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: a.games.editLabel("Ascendrya") }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.games.form.githubRepo).fill("ErwannL/idleproject");
  await page.getByRole("button", { name: a.common.save }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  expect(await postRelease(page, "v10.38.0", ["Nouvelle zone : les Hauts-Plateaux", "Sauvegarde plus rapide"], 200038001)).toBe(200);
  await ctx.close();
}
