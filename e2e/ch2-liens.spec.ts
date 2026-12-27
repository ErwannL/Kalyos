import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../playwright.config";

test.describe.configure({ mode: "serial" });

const SLUG = "e2e-liens-github";
const NAME = "Jeu liens GitHub E2E";
const REPO_REFUSE = "kalyos-e2e/demo-refuse";
const REPO_ACCEPTE = "kalyos-e2e/demo-accepte";

// Rapports fictifs uniquement : jamais de rapport d'audit réel dans ce repo public.
const report = (repo: string, verdict: "accepte" | "refuse") =>
  JSON.stringify({
    repo,
    auditedAt: new Date().toISOString(),
    commitSha: "c".repeat(40),
    verdict,
    reasons: verdict === "refuse" ? [{ code: "secret", detail: "Clé factice trouvée dans un fichier de test" }] : [],
    report: `# Rapport fictif\n\nVerdict : ${verdict}`,
  });

async function login(page: Page) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill("owner@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function importReport(page: Page, repo: string, verdict: "accepte" | "refuse") {
  await page.goto("/admin/liens-github");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Rapport d'audit (JSON)").fill(report(repo, verdict));
  await page.getByRole("button", { name: "Importer le rapport" }).click();
  await expect(page).toHaveURL(/\/admin\/liens-github\/[^/]+/);
  await expect(page.getByTestId("audit-verdict")).toHaveText(verdict === "accepte" ? "Accepté" : "Refusé");
}

async function openGame(page: Page) {
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: `Éditer ${NAME}` }).click();
  await page.waitForLoadState("networkidle");
}

test("liens GitHub : refus sans audit accepté, import de rapports, bouton public conditionné au dernier audit", async ({ page }) => {
  await login(page);

  // Création du jeu publié, repo non audité : la case est refusée, rien n'est enregistré.
  await page.goto("/admin/jeux/nouveau");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Nom", { exact: true }).fill(NAME);
  await page.getByLabel(/^Slug/).fill(SLUG);
  await page.getByLabel("Accroche").fill("Jeu de test des liens GitHub");
  await page.getByLabel("Genre").fill("Test");
  await page.getByLabel(/^Repo GitHub/).fill(REPO_REFUSE);
  await page.getByLabel("Dossier").selectOption({ label: "Jeux de voitures" }); // l'accueil est plein
  await page.getByLabel("Publié").check();
  await expect(page.getByLabel(/^Afficher le lien public/)).not.toBeChecked(); // jamais activé par défaut
  await page.getByLabel(/^Afficher le lien public/).check();
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Lien refusé");
  await expect(page).toHaveURL(/\/admin\/jeux\/nouveau/);

  // Création sans la case.
  await page.getByLabel(/^Afficher le lien public/).uncheck();
  await page.getByRole("button", { name: "Créer le jeu" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);

  // Rapport refusé : motifs visibles dans la liste, et la case reste refusée avec les motifs.
  await importReport(page, REPO_REFUSE, "refuse");
  await page.goto("/admin/liens-github");
  const row = page.getByRole("row", { name: new RegExp(REPO_REFUSE) });
  await expect(row).toContainText("Refusé le");
  await expect(row).toContainText("Secret détecté");
  await openGame(page);
  await expect(page.getByTestId("repo-audit-status")).toContainText("Audit refusé le");
  await page.getByLabel(/^Afficher le lien public/).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Lien refusé : Secret détecté");

  // Repo accepté : rapport importé, puis la case est enregistrée.
  await importReport(page, REPO_ACCEPTE, "accepte");
  await openGame(page);
  await page.getByLabel(/^Repo GitHub/).fill(REPO_ACCEPTE);
  await page.getByLabel(/^Afficher le lien public/).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await page.goto("/admin/liens-github");
  const okRow = page.getByRole("row", { name: new RegExp(REPO_ACCEPTE) });
  await expect(okRow).toContainText("Accepté le");

  // Page publique : bouton « Voir sur GitHub » vers le repo accepté.
  await page.goto("/?render=lite");
  await expect(page.getByRole("link", { name: new RegExp(`Voir le code de ${NAME}`) })).toHaveAttribute("href", `https://github.com/${REPO_ACCEPTE}`);
  await expect(page.getByRole("link", { name: new RegExp(`Voir le code de ${NAME}`) })).toHaveCount(1);
  await page.goto(`/jeux/${SLUG}`);
  await expect(page.getByRole("link", { name: `Voir le code de ${NAME} sur GitHub` })).toHaveAttribute("href", `https://github.com/${REPO_ACCEPTE}`);

  // Un refus arrive ensuite : le lien est désactivé et le bouton disparaît.
  await importReport(page, REPO_ACCEPTE, "refuse");
  await expect(page.getByRole("status")).toContainText("désactivé");
  await page.goto("/?render=lite");
  await expect(page.getByText(NAME)).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(`Voir le code de ${NAME}`) })).toHaveCount(0);
  await page.goto(`/jeux/${SLUG}`);
  await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(`Voir le code de ${NAME}`) })).toHaveCount(0);
  // Nettoyage : le jeu dédié est supprimé, pour ne pas changer la grille des jeux vue par les autres specs (cube.spec).
  await page.goto("/admin/jeux");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `Supprimer ${NAME}` }).click();
  await page.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(page.getByRole("row", { name: new RegExp(NAME) })).toHaveCount(0);
});
