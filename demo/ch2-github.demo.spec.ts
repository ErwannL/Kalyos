import { createHmac } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../playwright.config";
import fixture from "../src/lib/github/fixtures/release-published.json";
import { getDictionary } from "../src/i18n";

// Démo du chapitre 2 (liens GitHub) : une seule page, une seule vidéo. Aucun appel externe réel : l'API GitHub est le faux
// serveur de e2e/fake-github.mjs (GITHUB_API_URL), les rapports d'audit sont fictifs. Libellés lus dans src/i18n.
const fr = getDictionary("fr");
const a = fr.admin;
const OUT = "demo/out";
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (/^ch2-.*\.png$/.test(f)) rmSync(`${OUT}/${f}`); // pas de captures périmées (les nôtres seulement)

const MEMBER_EMAIL = "github@e2e.test"; // compte créé dans `prepare` (playwright.demo.config.ts)
const MEMBER_NAME = "Gaël GitHub";
const REPO_REFUSE = "kalyos-e2e/demo-refuse";
const REPO_SECRET = "kalyos-e2e/demo-secret"; // connu du faux GitHub : public, licencié, mais son diff contient un faux secret
const BASE_SHA = "e".repeat(40); // commit de base connu du faux GitHub
const HEAD_SHA = "f".repeat(40);
const tag = Date.now().toString(36);

/** Capture nommée « ch2-<nom>.png ». Page entière par défaut. */
async function shot(page: Page, name: string, fullPage = true) {
  await page.waitForTimeout(600); // laisse finir les animations
  await page.screenshot({ path: `${OUT}/ch2-${name}.png`, fullPage });
}

async function login(page: Page, email: string) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.common.emailAddress).fill(email);
  await page.getByLabel(a.common.password).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: a.login.submit }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

// Rapports fictifs et courts : jamais de rapport d'audit réel dans ce repo public.
const reportJson = (repo: string, verdict: "accepte" | "refuse", commitSha: string) =>
  JSON.stringify({
    repo,
    auditedAt: new Date().toISOString(),
    commitSha,
    verdict,
    reasons:
      verdict === "refuse"
        ? [
            { code: "secret", detail: "Clé factice trouvée dans un fichier de configuration (démo)" },
            { code: "licence_absente", detail: "Aucun fichier LICENSE (démo)" },
          ]
        : [],
    report: `# Rapport d'audit fictif\n\nRepo : ${repo}\n\nVerdict : ${verdict}\n\n- Secrets : ${verdict === "refuse" ? "1 clé factice" : "aucun"}\n- Licence : ${verdict === "refuse" ? "absente" : "MIT"}\n`,
  });

async function importReport(page: Page, json: string, verdict: "accepte" | "refuse") {
  await page.goto("/admin/liens-github");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.githubLinks.import.json).fill(json);
  await page.getByRole("button", { name: a.githubLinks.import.submit }).click();
  await expect(page).toHaveURL(/\/admin\/liens-github\/[^/]+/);
  await expect(page.getByTestId("audit-verdict")).toHaveText(a.githubLinks.detail.verdicts[verdict]);
}

async function createGame(page: Page, name: string, slug: string, repo: string, linkPublic: boolean) {
  await page.goto("/admin/jeux/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.common.name, { exact: true }).fill(name);
  await page.getByLabel(a.games.form.slug).fill(slug);
  await page.getByLabel(a.games.form.pitch).fill("Jeu fictif de la démo du chapitre 2");
  await page.getByLabel(a.games.form.genre).fill("Démo");
  await page.getByLabel(a.games.form.githubRepo).fill(repo);
  await page.getByLabel(a.games.form.folder, { exact: true }).selectOption({ label: "Jeux de voitures" }); // l'accueil est plein (6 éléments)
  await page.getByLabel(a.games.form.published).check();
  if (linkPublic) await page.getByLabel(a.githubLinks.form.linkPublic).check();
  await page.getByRole("button", { name: a.games.form.create }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
}

async function openGame(page: Page, name: string) {
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: a.games.editLabel(name) }).click();
  await page.waitForLoadState("networkidle");
}

test("démo chapitre 2 : liens GitHub (membres, accord, audits, désactivation automatique)", async ({ page, browser, request }) => {
  const g = a.githubMembers;
  await login(page, "owner@e2e.test");

  // ---------- a. Profil GitHub d'un membre, vérifié par l'admin ----------
  await page.goto("/admin/utilisateurs");
  await page.waitForLoadState("networkidle");
  const row = () => page.getByRole("row").filter({ hasText: MEMBER_EMAIL });
  await row().locator('[data-tour="studio-github"]').fill("profil-inexistant-demo");
  await row().getByRole("button", { name: a.common.save }).click();
  await expect(row().getByRole("alert")).toContainText(g.notFound);
  await shot(page, "admin-membre-github-introuvable");

  await row().locator('[data-tour="studio-github"]').fill("https://github.com/ErwannL");
  await row().getByRole("button", { name: a.common.save }).click();
  await expect(row().getByRole("status")).toContainText(g.saved);
  await page.reload();
  await expect(row().getByRole("link", { name: "ErwannL" })).toBeVisible();
  await expect(row()).toContainText(g.notShown);
  await shot(page, "admin-membre-github-verifie");

  // Pas d'accord du membre : /studio n'affiche pas encore de lien.
  await page.goto("/studio");
  await expect(page.locator("main h1").first()).toBeVisible();
  await expect(page.locator('a[href="https://github.com/ErwannL"]')).toHaveCount(0);
  await shot(page, "studio-sans-accord");

  // ---------- b. Le membre donne son accord ----------
  const memberCtx = await browser.newContext();
  const mp = await memberCtx.newPage();
  await login(mp, MEMBER_EMAIL);
  await mp.waitForLoadState("networkidle");
  await mp.getByLabel(g.consentLabel).check();
  await mp.getByRole("button", { name: a.common.save }).click();
  await expect(mp.getByRole("status").filter({ hasText: g.consentSaved })).toBeVisible();
  await memberCtx.close();

  await page.goto("/studio");
  await expect(page.getByRole("heading", { name: fr.studioGithub.title })).toBeVisible();
  await expect(page.getByRole("link", { name: fr.studioGithub.profileOf(MEMBER_NAME) })).toHaveAttribute("href", "https://github.com/ErwannL");
  await shot(page, "studio-equipe-github");

  // ---------- c. Jeu publié dont le repo est refusé à l'audit ----------
  const refuseName = `Jeu Refusé ${tag}`;
  await createGame(page, refuseName, `demo-refuse-${tag}`, REPO_REFUSE, false);
  await importReport(page, reportJson(REPO_REFUSE, "refuse", "c".repeat(40)), "refuse");
  await shot(page, "admin-rapport-audit");
  await openGame(page, refuseName);
  await page.getByLabel(a.githubLinks.form.linkPublic).check();
  await page.getByRole("button", { name: a.common.save }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(a.githubLinks.form.refusedReasons("").trim());
  await expect(page.locator("main").getByRole("alert")).toContainText(a.githubLinks.reasonLabels.secret);
  await shot(page, "admin-lien-refuse");

  await page.goto("/admin/liens-github");
  const refuseRow = page.getByRole("row", { name: new RegExp(REPO_REFUSE) });
  await expect(refuseRow).toContainText(a.githubLinks.reasonLabels.secret);
  await expect(refuseRow).toContainText(a.githubLinks.reasonLabels.licence_absente);
  await shot(page, "admin-liens-github");

  // ---------- d. Jeu publié avec un repo accepté : bouton « Voir sur GitHub » ----------
  const okName = `Jeu Audité ${tag}`;
  await importReport(page, reportJson(REPO_SECRET, "accepte", BASE_SHA), "accepte");
  const okSlug = `demo-secret-${tag}`;
  await createGame(page, okName, okSlug, REPO_SECRET, true);
  await page.goto(`/jeux/${okSlug}`);
  const viewLink = page.getByRole("link", { name: fr.gameGithub.label(okName) });
  await expect(viewLink).toHaveAttribute("href", `https://github.com/${REPO_SECRET}`);
  await viewLink.scrollIntoViewIfNeeded();
  await shot(page, "fiche-voir-sur-github", false);

  // ---------- e. Release avec un faux secret : audit automatique, lien désactivé ----------
  const now = new Date().toISOString();
  const body = JSON.stringify({
    ...fixture,
    action: "published",
    release: { ...fixture.release, id: 200039888, tag_name: "v0.0.1-demo", prerelease: true, target_commitish: HEAD_SHA, created_at: now, published_at: now },
    repository: { ...fixture.repository, full_name: REPO_SECRET },
  });
  const res = await request.post("/api/webhooks/github", {
    data: body,
    headers: {
      "Content-Type": "application/json",
      "X-GitHub-Event": "release",
      "X-Hub-Signature-256": "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex"),
    },
  });
  expect(res.status()).toBe(200);
  await expect
    .poll(
      async () => {
        await page.goto(`/jeux/${okSlug}`);
        return page.getByText(fr.gameGithub.view).count();
      },
      { timeout: 30_000, intervals: [500, 1000, 2000] },
    )
    .toBe(0);
  await expect(page.getByRole("heading", { level: 1, name: okName })).toBeVisible();
  await shot(page, "fiche-lien-desactive", false);

  await page.goto("/admin/liens-github");
  const autoRow = page.getByRole("row", { name: new RegExp(REPO_SECRET) });
  await expect(autoRow).toContainText(a.githubLinks.reasonLabels.secret);
  await shot(page, "admin-audit-auto-refus");
});
