import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../playwright.config";
import fixture from "../src/lib/github/fixtures/release-published.json";

test.describe.configure({ mode: "serial" });

const SLUG = "e2e-release-audit";
const NAME = "Jeu audit de release E2E";
const REPO = "kalyos-e2e/demo-secret";
const BASE_SHA = "e".repeat(40); // commit de base connu du faux GitHub (compare/<base>...<head>)
const HEAD_SHA = "f".repeat(40);

const acceptedReport = JSON.stringify({
  repo: REPO,
  auditedAt: new Date().toISOString(),
  commitSha: BASE_SHA,
  verdict: "accepte",
  reasons: [],
  report: "# Rapport fictif\n\nVerdict : accepte",
});

async function login(page: Page) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill("owner@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

test("release avec un faux secret : le lien GitHub est désactivé automatiquement", async ({ page, request }) => {
  await login(page);

  // Rapport accepté (commit de base connu), puis jeu publié lié au repo avec la case cochée.
  await page.goto("/admin/liens-github");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Rapport d'audit (JSON)").fill(acceptedReport);
  await page.getByRole("button", { name: "Importer le rapport" }).click();
  await expect(page.getByTestId("audit-verdict")).toHaveText("Accepté");

  await page.goto("/admin/jeux/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom", { exact: true }).fill(NAME);
  await page.getByLabel(/^Slug/).fill(SLUG);
  await page.getByLabel("Accroche").fill("Jeu de test de l'audit automatique");
  await page.getByLabel("Genre").fill("Test");
  await page.getByLabel(/^Repo GitHub/).fill(REPO);
  await page.getByLabel("Dossier").selectOption({ label: "Jeux de voitures" }); // l'accueil est plein
  await page.getByLabel("Publié").check();
  await page.getByLabel(/^Afficher le lien public/).check();
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);

  await page.goto(`/jeux/${SLUG}`);
  await expect(page.getByRole("link", { name: new RegExp(`Voir le code de ${NAME}`) })).toHaveAttribute("href", `https://github.com/${REPO}`);

  // Webhook de release signé pour ce repo : l'audit automatique tourne après la réponse.
  const now = new Date().toISOString();
  const body = JSON.stringify({
    ...fixture,
    action: "published",
    release: { ...fixture.release, id: 200039777, tag_name: "v0.0.1-e2e", prerelease: true, target_commitish: HEAD_SHA, created_at: now, published_at: now },
    repository: { ...fixture.repository, full_name: REPO },
  });
  const signature = "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex");
  const res = await request.post("/api/webhooks/github", {
    data: body,
    headers: { "Content-Type": "application/json", "X-GitHub-Event": "release", "X-Hub-Signature-256": signature },
  });
  expect(res.status()).toBe(200);

  // Le bouton disparaît de la fiche.
  await expect
    .poll(
      async () => {
        await page.goto(`/jeux/${SLUG}`);
        return page.getByRole("link", { name: new RegExp(`Voir le code de ${NAME}`) }).count();
      },
      { timeout: 30_000, intervals: [500, 1000, 2000] },
    )
    .toBe(0);
  await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();

  // L'admin montre le refus avec le motif « secret », et la case du jeu est décochée.
  await page.goto("/admin/liens-github");
  const row = page.getByRole("row", { name: new RegExp(REPO) });
  await expect(row).toContainText("Refusé le");
  await expect(row).toContainText("Secret détecté");
  await row.getByRole("link", { name: "Voir le rapport" }).click();
  await expect(page.getByTestId("audit-verdict")).toHaveText("Refusé");
  await expect(page.getByRole("button", { name: "Relancer l'audit automatique" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("AKI" + "AQWERTYUIOPASDFGH");
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: `Éditer ${NAME}` }).click();
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel(/^Afficher le lien public/)).not.toBeChecked();
  // Nettoyage : le jeu dédié est supprimé, pour ne pas changer la grille des jeux vue par les autres specs (cube.spec).
  await page.goto("/admin/jeux");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `Supprimer ${NAME}` }).click();
  await page.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(page.getByRole("row", { name: new RegExp(NAME) })).toHaveCount(0);
});
