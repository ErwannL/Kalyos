import { createHmac } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD, E2E_WEBHOOK_SECRET } from "../playwright.config";
import fixture from "../src/lib/github/fixtures/release-published.json";
import { defaultStack, sampleCrashArchive } from "../src/lib/crash/test-archive";
import { getDictionary } from "../src/i18n";

// Textes lus dans les dictionnaires de l'application (src/i18n) : la démo suit les libellés au lieu de les dupliquer.
const fr = getDictionary("fr");
const en = getDictionary("en");
const a = fr.admin;
const aen = en.admin;
const PASSWORD_MIN = 12; // MIN_PASSWORD_LENGTH (src/lib/auth/validation.ts)

// Démo filmée : une seule page, donc une seule vidéo 1280x720 continue. Aucun appel externe réel :
// Ascendrya (faux serveur), GitHub (webhook signé local), Claude (traducteur factice), e-mails (mémoire).
const OUT = "demo/out";
mkdirSync(OUT, { recursive: true });
// Pas de captures périmées : seulement les captures numérotées de ce parcours (les autres specs *.demo.spec.ts gèrent les leurs).
for (const f of readdirSync(OUT)) if (/^\d{2}-.*\.png$/.test(f)) rmSync(`${OUT}/${f}`);

const tag = Date.now().toString(36);
const PLAYER_PASSWORD = "mot-de-passe-joueur-demo";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const CSV = '﻿Key,SourceString\r\nMenu_Play,"Play, now"\r\nMenu_Gate,"Open the Mana gate {0}"\r\n';

let n = 0;
/** Capture nommée « NN-page-état.png » ; l'ordre numérique suit le parcours. Page entière par défaut ; l'accueil (hero plein écran) reste en fenêtre. */
async function shot(page: Page, name: string, fullPage = true) {
  await page.waitForTimeout(600); // laisse finir les animations
  n += 1;
  await page.screenshot({ path: `${OUT}/${String(n).padStart(2, "0")}-${name}.png`, fullPage });
}

async function adminLogin(page: Page, capture = false) {
  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  if (capture) await shot(page, "admin-connexion-formulaire");
  await page.getByLabel(a.common.emailAddress).fill("owner@e2e.test");
  await page.getByLabel(a.common.password).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: a.login.submit }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Prépare, hors vidéo : relie Ascendrya à son repo puis envoie une release signée (mock GitHub). */
async function seedChangelog(baseURL: string, browser: import("@playwright/test").Browser) {
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await adminLogin(page);
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: a.games.editLabel("Ascendrya") }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.games.form.githubRepo).fill("ErwannL/idleproject");
  await page.getByRole("button", { name: a.common.save }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  const now = new Date().toISOString();
  const body = JSON.stringify({ ...fixture, release: { ...fixture.release, created_at: now, published_at: now } });
  const res = await page.request.post("/api/webhooks/github", {
    data: body,
    headers: {
      "Content-Type": "application/json",
      "X-GitHub-Event": "release",
      "X-Hub-Signature-256": "sha256=" + createHmac("sha256", E2E_WEBHOOK_SECRET).update(body).digest("hex"),
    },
  });
  expect(res.status()).toBe(200);
  await ctx.close();
}

test("démo Kalyos : parcours public puis parcours admin", async ({ page, browser, baseURL, request }) => {
  await seedChangelog(baseURL!, browser);

  // ---------- Parcours public ----------
  await page.goto("/");
  const hero = page.locator("[data-render-mode]");
  await expect(hero).toHaveAttribute("data-render-ready", "true", { timeout: 30_000 });
  const mode = await hero.getAttribute("data-render-mode");
  // 3D si WebGL (et FPS) le permettent ; sinon la version légère est ce que ce poste affiche réellement.
  await shot(page, mode === "3d" ? "accueil-3d" : "accueil-lite-webgl-indisponible", false);
  await page.mouse.wheel(0, 700);
  await shot(page, `accueil-${mode}-apres-scroll`, false);

  // Mode dégradé forcé (prefers-reduced-motion) : version 2D légère.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(hero).toHaveAttribute("data-render-ready", "true");
  await expect(hero).toHaveAttribute("data-render-mode", "lite");
  await expect(page.locator("canvas")).toHaveCount(0);
  await shot(page, "accueil-mode-degrade-force", false);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await page.goto("/studio");
  await expect(page.locator("main h1").first()).toBeVisible(); // titre saisi dans l'admin (contenu du seed), pas un texte d'interface
  await shot(page, "studio");

  // Fiche d'un jeu : elle mène à son site.
  await page.goto("/jeux/ascendrya");
  await expect(page.getByRole("link", { name: fr.games.gameSite })).toHaveAttribute("href", "https://ascendrya.com/");
  await shot(page, "fiche-ascendrya");

  // Espace presse public (avant que l'admin ne le remplisse : aucun contact, pas de kit).
  await page.goto("/presse");
  await expect(page.getByRole("heading", { level: 1, name: fr.press.title })).toBeVisible();
  await expect(page.getByRole("region", { name: fr.press.contact })).toContainText(fr.press.noContact);
  await shot(page, "presse-avant-edition");

  // Site en anglais : le sélecteur de langue bascule /presse vers /en/presse, le choix est mémorisé.
  await page.goto("/presse");
  await page.waitForLoadState("networkidle");
  const switcher = page.getByTestId("language-switcher");
  await expect(switcher).toHaveText(fr.language.names.en);
  await shot(page, "site-fr-selecteur-de-langue");
  await switcher.click();
  await expect(page).toHaveURL(/\/en\/presse$/);
  await expect(page.getByRole("heading", { level: 1, name: en.press.title })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await shot(page, "site-en-presse");

  // Newsletter (en anglais, depuis /en) : consentement explicite, e-mail de confirmation dans la boîte en mémoire.
  const news = `demo-news-${tag}@e2e.test`;
  await page.goto("/en");
  await page.waitForLoadState("networkidle");
  // L'accueil démarre en version légère puis passe en 3D une fois ses capacités mesurées (≈ 0,7 s) : ses formulaires sont
  // alors remontés et une saisie commencée avant est perdue. « networkidle » peut rendre la main avant ce passage.
  await expect(hero).toHaveAttribute("data-render-ready", "true", { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Kalyos" })).toBeVisible();
  await shot(page, "site-en-accueil", false);
  const formEn = page.getByRole("region", { name: en.home.newsletterTitle });
  await formEn.scrollIntoViewIfNeeded();
  await formEn.getByLabel(en.newsletter.email, { exact: true }).fill(`en-${news}`);
  await formEn.getByRole("checkbox").check();
  await formEn.getByRole("button", { name: en.newsletter.subscribe }).click();
  await expect(formEn.getByRole("status")).toBeVisible();
  await shot(page, "site-en-newsletter-confirmation", false);
  // Retour au français pour le reste du parcours.
  await page.goto("/en/presse");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("language-switcher")).toHaveText(en.language.names.fr);
  await page.getByTestId("language-switcher").click();
  await expect(page).toHaveURL(/\/presse$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");

  // Newsletter : consentement explicite, e-mail de confirmation dans la boîte en mémoire.
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(hero).toHaveAttribute("data-render-ready", "true", { timeout: 30_000 }); // même raison que sur /en : pas de saisie avant la fin de la détection
  // Captures en fenêtre, jamais en page entière, pendant la saisie : une capture de page entière redimensionne la fenêtre, le
  // cube 3D rame pendant ce temps sur une machine lente et l'accueil bascule en version légère au milieu du parcours filmé.
  // Le formulaire garde sa saisie à travers cette bascule (SubscribeForm), mais la démo doit montrer l'accueil tel qu'il s'ouvre.
  const form = page.getByRole("region", { name: fr.home.newsletterTitle });
  await form.scrollIntoViewIfNeeded();
  await form.getByLabel(fr.newsletter.email, { exact: true }).fill(news);
  await form.getByRole("checkbox").check();
  await shot(page, "newsletter-formulaire-rempli", false);
  await form.getByRole("button", { name: fr.newsletter.subscribe }).click();
  await expect(form.getByRole("status")).toContainText("e-mail de confirmation"); // extrait de fr.newsletter.done
  await shot(page, "newsletter-confirmation-envoyee", false);

  // Compte joueur.
  const playerEmail = `demo-joueur-${tag}@e2e.test`;
  await page.goto("/compte/inscription");
  await shot(page, "compte-inscription-formulaire");
  await page.getByLabel(fr.auth.email, { exact: true }).fill(playerEmail);
  await page.getByLabel(fr.auth.username, { exact: true }).fill(`Joueuse_${tag}`.slice(0, 20));
  await page.getByLabel(fr.auth.passwordMin(PASSWORD_MIN)).fill(PLAYER_PASSWORD);
  await page.getByLabel(new RegExp(fr.auth.consentLink)).check();
  await page.getByRole("button", { name: fr.auth.createAccount }).click();
  await expect(page).toHaveURL(/\/compte$/);
  await shot(page, "compte-joueur-tableau");

  // Newsletter depuis le compte : pas de champ e-mail (adresse du compte), consentement non pré-coché, double opt-in.
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: fr.account.subsTitle })).toBeVisible();
  await expect(page.getByText(fr.account.noSubs)).toBeVisible();
  const consent = page.getByRole("checkbox").first();
  await expect(consent).not.toBeChecked();
  await consent.check();
  await page.getByRole("button", { name: fr.newsletter.subscribeTo(fr.newsletter.studioList) }).click();
  await expect(page.getByRole("list", { name: fr.account.mySubs })).toContainText(
    `${fr.newsletter.studioList} : ${fr.account.subPending}`,
  );
  await shot(page, "compte-newsletter-en-attente-de-confirmation");

  // ---------- Parcours admin ----------
  await adminLogin(page);
  await shot(page, "admin-accueil-apres-connexion");

  await page.goto("/admin/jeux");
  await shot(page, "admin-jeux-liste");
  await page.goto("/admin/jeux/nouveau");
  await page.waitForLoadState("networkidle");
  const slug = `demo-jeu-${tag}`;
  const gameName = `Jeu Démo ${tag}`;
  await page.getByLabel(a.common.name, { exact: true }).fill(gameName);
  await page.getByLabel(a.games.form.slug).fill(slug);
  await page.getByLabel(a.games.form.pitch).fill("Un jeu créé pendant la démo");
  await page.getByLabel(a.games.form.genre).fill("Aventure");
  await page.getByLabel(a.games.form.folder, { exact: true }).selectOption({ label: "Jeux de voitures" }); // l'accueil est plein (6 éléments)
  await page.getByLabel(a.games.form.published).check();
  await shot(page, "admin-jeux-creation");
  await page.getByRole("button", { name: a.games.form.create }).click();
  await expect(page).toHaveURL(/\/admin\/jeux$/);
  await shot(page, "admin-jeux-apres-creation");

  await page.goto("/admin/pages");
  await shot(page, "admin-pages-liste");
  await page.getByRole("link", { name: a.pages.editLabel("Le studio") }).click(); // titre de la page « studio » du seed
  await page.waitForLoadState("networkidle");
  await shot(page, "admin-pages-edition");

  await page.goto("/admin/medias");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(new RegExp(`^${a.media.file}`)).setInputFiles({ name: "pixel.png", mimeType: "image/png", buffer: PNG });
  await page.getByLabel(a.media.alt).first().fill(`Pixel démo ${tag}`);
  await page.getByRole("button", { name: a.media.upload }).click();
  await expect(page.locator("main").getByRole("status").first()).toHaveText(a.media.uploaded);
  await shot(page, "admin-medias-apres-televersement");

  // Espace presse : l'admin le remplit, la page publique le reflète.
  await page.goto("/admin/presse");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.press.studioText).fill(`Kalyos est un studio indépendant de trois personnes. **Démo ${tag}.**`);
  await page.getByLabel(a.press.contact).fill(`presse-${tag}@kalyos.test`);
  await page.getByLabel("Ascendrya").check();
  await page.getByLabel(/pixel\.png/).check();
  await shot(page, "admin-presse-formulaire");
  await page.getByRole("button", { name: a.common.save }).click();
  await expect(page.getByRole("status").filter({ hasText: a.press.saved })).toBeVisible();
  await page.goto("/presse");
  await expect(page.getByRole("region", { name: fr.press.contact })).toContainText(`presse-${tag}@kalyos.test`);
  await expect(page.getByRole("link", { name: fr.press.download("pixel.png") })).toBeVisible();
  await shot(page, "presse-apres-edition");

  await page.goto("/admin/ascendrya");
  await expect(page.getByTestId("stat-total")).toHaveText("60");
  await shot(page, "admin-ascendrya-preinscriptions");

  // Classement avec bornes de score : l'admin les fixe, l'API les applique (422 hors bornes) et renvoie le top 10.
  const boardKey = `demo-board-${tag}`;
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: a.games.editLabel(gameName) }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: a.games.leaderboards, exact: true }).click();
  await expect(page.getByRole("heading", { name: a.leaderboards.title(gameName) })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.achievements.keyLabel).fill(boardKey);
  await page.getByLabel(a.common.name, { exact: true }).fill("Meilleurs scores");
  await page.getByLabel(a.leaderboards.minLabel).fill("100");
  await page.getByLabel(a.leaderboards.maxLabel).fill("5000");
  await shot(page, "admin-classement-bornes-formulaire");
  await page.getByRole("button", { name: a.leaderboards.create }).click();
  await expect(page.getByRole("status")).toHaveText(a.leaderboards.saved);
  await expect(page.getByRole("row").filter({ hasText: boardKey })).toContainText(a.leaderboards.range(100, 5000));
  await shot(page, "admin-classement-bornes-enregistrees");

  const login = await request.post("/api/v1/auth/login", { data: { email: playerEmail, password: PLAYER_PASSWORD, game: slug } });
  expect(login.status()).toBe(200);
  const auth = { Authorization: `Bearer ${(await login.json()).access_token}` };
  const scoresUrl = `/api/v1/games/${slug}/leaderboards/${boardKey}/scores`;
  const tooHigh = await request.post(scoresUrl, { headers: auth, data: { score: 9_999_999 } });
  expect(tooHigh.status()).toBe(422);
  expect((await tooHigh.json()).error.code).toBe("score_out_of_range");
  expect((await request.post(scoresUrl, { headers: auth, data: { score: 42 } })).status()).toBe(422);
  expect((await request.post(scoresUrl, { headers: auth, data: { score: 2500 } })).status()).toBe(200);
  const top = await (await request.get(`/api/v1/games/${slug}/leaderboards/${boardKey}?limit=10`, { headers: auth })).json();
  // Le nom affiché du classement est le pseudo choisi à l'inscription (compte unique).
  expect(top.entries[0]).toMatchObject({ display_name: `Joueuse_${tag}`.slice(0, 20), score: 2500 });

  // Crash : clé d'ingestion du jeu créé, deux groupes de test, puis page des crashs.
  await page.goto("/admin/jeux");
  await page.getByRole("link", { name: a.games.editLabel(gameName) }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: a.games.crashKey.generate }).click();
  const key = (await page.getByTestId("ingest-key").textContent())!.trim();
  const q = "AppID=kalyos&AppVersion=1.0.0&AppEnvironment=Production&UploadType=crashreports&UserID=anon";
  const crash = await request.post(`/api/crash/unreal/${slug}?${q}&key=${key}`, {
    data: sampleCrashArchive({ guid: `UE4CC-Windows-demo-${tag}`, errorMessage: "Access violation (démo)" }),
  });
  expect(crash.status()).toBe(200);
  // Second groupe (pile différente), supprimé plus bas pour montrer la suppression d'un groupe.
  const otherStack = defaultStack("0x00007ff7cafe0000", "9f9f9f").map((l) => l.replace(/KalyosGame-Win64-Shipping/g, "KalyosGame-Win64-Debug"));
  const crash2 = await request.post(`/api/crash/unreal/${slug}?${q.replace("1.0.0", "1.1.0")}&key=${key}`, {
    data: sampleCrashArchive({ guid: `UE4CC-Windows-demo2-${tag}`, errorMessage: "Assertion failed (démo, groupe à supprimer)", callStack: otherStack }),
  });
  expect(crash2.status()).toBe(200);
  await page.goto("/admin/crashs");
  await page.getByLabel(a.common.game).selectOption({ label: gameName });
  await page.getByRole("button", { name: a.common.filter }).click();
  await expect(page.getByTestId("by-version")).toBeVisible();
  const groups = page.getByRole("link", { name: new RegExp(`^${a.crashes.crash} : `) });
  await expect(groups).toHaveCount(2);
  await shot(page, "admin-crashs-par-version");
  await groups.first().click();
  await expect(page.getByTestId("call-stack")).toBeVisible();
  await shot(page, "admin-crashs-detail");

  // Suppression d'un groupe de crashs (owner) : le groupe et ses rapports disparaissent de la liste.
  await page.goBack(); // groupe de la version 1.1.0 (pile « Debug ») : on le retrouve par son filtre de version
  await page.getByLabel(a.common.version).fill("1.1.0");
  await page.getByRole("button", { name: a.common.filter }).click();
  await expect(groups).toHaveCount(1);
  await groups.first().click();
  await expect(page.getByTestId("call-stack")).toContainText("Debug");
  await shot(page, "admin-crashs-suppression-groupe-avant");
  await page.getByRole("button", { name: a.crashes.deleteGroup }).click();
  await expect(page).toHaveURL(/\/admin\/crashs$/);
  await page.getByLabel(a.common.game).selectOption({ label: gameName });
  await page.getByRole("button", { name: a.common.filter }).click();
  await expect(groups).toHaveCount(1);
  await expect(page.getByTestId("by-version")).not.toContainText("1.1.0");
  await shot(page, "admin-crashs-suppression-groupe-apres");

  await page.goto("/admin");
  await expect(page.getByTestId("block-players")).toBeVisible();
  await expect(page.getByTestId("prereg-total")).toHaveText("60");
  await shot(page, "admin-tableau-de-bord");

  // Localize avec le traducteur factice (aucun appel à l'API Anthropic).
  await page.goto("/admin/localize");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(a.localize.create.name).fill(`Projet démo ${tag}`);
  await page.getByRole("button", { name: a.localize.create.submit }).click();
  await expect(page.getByRole("heading", { name: `Projet démo ${tag}` })).toBeVisible();
  await page.setInputFiles("#file", { name: "Game.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await page.getByRole("button", { name: a.localize.upload.submit }).click();
  await expect(page.getByRole("status")).toContainText(a.localize.upload.done.replace(/\.$/, ""));
  await shot(page, "admin-localize-projet-importe");
  await page.getByRole("link", { name: "Game.csv" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: a.localize.translate.button }).click();
  await expect(page.getByRole("group", { name: a.localize.translate.confirmGroup })).toBeVisible();
  await shot(page, "admin-localize-confirmation-traduction");
  await page.getByRole("button", { name: a.localize.translate.confirm }).click();
  await expect(page.getByRole("status").filter({ hasText: "traduite(s)" })).toBeVisible();
  await expect(page.getByLabel(a.localize.entry.stateOf("Menu_Gate"))).toHaveValue("traduit-ia");
  await shot(page, "admin-localize-traduction-factice");

  await page.goto("/admin/journal");
  await expect(page.getByRole("heading", { level: 1, name: a.journal.title })).toBeVisible();
  await shot(page, "admin-journal");

  // Admin en anglais : préférence de langue du compte (pas de préfixe /en/admin), qui suit la navigation.
  await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("locale-select").selectOption({ label: a.locale.names.en });
  await page.getByRole("button", { name: a.locale.submit }).click();
  await expect(page.getByRole("heading", { level: 1, name: aen.dashboard.hello("Olivia Owner") })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await shot(page, "admin-en-tableau-de-bord");
  await page.goto("/admin/jeux");
  await expect(page.getByRole("heading", { level: 1, name: aen.games.title })).toBeVisible();
  await shot(page, "admin-en-jeux");
  await page.goto("/admin/crashs");
  await expect(page.getByRole("heading", { level: 1, name: aen.crashes.title })).toBeVisible();
  await shot(page, "admin-en-crashs");
  // Retour au français.
  await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("locale-select").selectOption({ label: aen.locale.names.fr });
  await page.getByRole("button", { name: aen.locale.submit }).click();
  await expect(page.getByRole("heading", { level: 1, name: a.dashboard.hello("Olivia Owner") })).toBeVisible();
});
