import { expect, test } from "@playwright/test";
import { E2E_PASSWORD } from "../../playwright.config";
import { defaultStack, sampleCrashArchive } from "../../src/lib/crash/test-archive";
import { getDictionary } from "../../src/i18n";
import { FPS, newCapturePage, Recorder } from "./engine";
import { postRelease, seedChangelog, signedRelease } from "./seed";

// Vidéo « démo » : 90 à 150 s, un chapitre par fonctionnalité, actions lentes, curseur visible, sous-titre d'une phrase.
// Rendu image par image (voir engine.ts) : la fluidité ne dépend pas de la vitesse du poste. Données simulées :
// Ascendrya (faux serveur), GitHub (webhook signé en local), Claude (traducteur factice), e-mails (mémoire).
const fr = getDictionary("fr");
const en = getDictionary("en");
const a = fr.admin;
const OUT = process.env.VIDEO_OUT ?? "docs/demo";
const TOTAL = 10;
const EST_SECONDS = Number(process.env.VIDEO_EST_SECONDS ?? 118); // sert seulement au filet d'avancement
const tag = Date.now().toString(36);
const CSV = '﻿Key,SourceString\r\nMenu_Play,"Play, now"\r\nMenu_Gate,"Open the Mana gate {0}"\r\n';

test("vidéo démo : dix chapitres, image par image", async ({ browser, baseURL, request }) => {
  test.setTimeout(3 * 60 * 60 * 1000);
  await seedChangelog(baseURL!, browser); // hors image : Ascendrya relié à son repo, première release publiée
  const { page } = await newCapturePage(browser, baseURL!);
  const rec = new Recorder(page, `${OUT}/kalyos-demo.mp4`, { maxrate: "1400k" });
  rec.total = EST_SECONDS;
  rec.state = { demoTag: true, cursor: { x: 640, y: 400 } };
  const cap = (text: string | null) => {
    rec.state.caption = text;
  };
  const chapters: { n: number; title: string; start: number }[] = [];

  /** Carton de chapitre (1,5 s, en mono). La page suivante se charge derrière le carton, hors image. */
  async function chapter(n: number, title: string, setup: () => Promise<void>) {
    cap(null);
    chapters.push({ n, title, start: rec.time });
    const N = Math.round(1.5 * FPS);
    const num = `${String(n).padStart(2, "0")} / ${TOTAL}`;
    for (let i = 0; i < N; i++) {
      if (i === 3) await setup();
      await rec.frame({ card: { num, title, p: i / (N - 1) }, cursor: null });
    }
  }

  // Affiche : la scène intérieure du cube avec le titre (image fixe, hors vidéo).
  await rec.goto("/?render=3d");
  await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-mode", "3d", { timeout: 60_000 });
  await rec.snapshotPng(`${OUT}/kalyos-demo-affiche.png`, {
    cube: { pos: 4, zoom: 1.06, mx: 0.3, my: 0 },
    scrollSeg: 5,
    hideHud: true,
    demoTag: true,
    poster: {
      kicker: "Démo guidée · 10 chapitres",
      title: "Kalyos,\nde l'intérieur.",
      sub: "Le site 3D, l'admin, les releases GitHub, les crashs, Localize. Données de démonstration.",
    },
  });

  // ---------------------------------------------------------------- 1. Site et cube 3D
  await chapter(1, "Site et cube 3D", async () => {
    await rec.goto("/?render=3d");
    await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-mode", "3d", { timeout: 60_000 });
    await expect(page.locator("canvas")).toHaveCount(1);
  });
  rec.state.captionTop = true; // le bas de l'écran est occupé par le HUD du cube
  cap("Le site s'ouvre sur un cube 3D : chaque face est une section du studio.");
  await rec.hold(2.2);
  cap("On fait défiler : le cube tourne face par face.");
  const faceNames = ["le studio", "les jeux", "la presse", "la newsletter"];
  for (let f = 1; f <= 4; f++) {
    await rec.scrollTo({ seg: f }, 1.4, { seg: f - 1 });
    cap(`Face ${f + 1} sur 5 : ${faceNames[f - 1]}.`);
    await rec.hold(1.2);
  }
  cap("Un dernier défilement fait entrer dans le cube : les jeux sont à l'intérieur.");
  await rec.scrollTo({ seg: 5 }, 2.4, { seg: 4 });
  await rec.hold(1.4);
  cap("Un clic sur un jeu ouvre sa page.");
  const canvas = (await page.locator(".cube-canvas").boundingBox())!;
  const px = canvas.x + canvas.width * 0.345;
  const py = canvas.y + canvas.height * 0.27;
  await rec.moveTo(px, py, 1.1);
  await rec.hold(0.5);
  await rec.clickAt(px, py, { after: () => expect(page).toHaveURL(/\/jeux\/ascendrya$/).then(() => rec.settle()) });

  rec.state.captionTop = false;
  // ---------------------------------------------------------------- 2. Page jeu et changelog
  await chapter(2, "Page jeu et changelog", async () => {
    await rec.goto("/jeux/ascendrya");
  });
  cap("La page d'un jeu : présentation, genre, état d'avancement.");
  await rec.hold(2.0);
  cap("Plus bas, le changelog vient d'une release GitHub.");
  await rec.reveal(page.getByRole("heading", { level: 2, name: fr.games.changelog }), 1.6);
  await rec.hold(1.8);
  cap("Le bandeau « Mise à jour disponible » invite les joueurs à mettre à jour.");
  const upd = page.getByRole("status").filter({ hasText: fr.games.updateAvailable });
  await rec.reveal(upd, 1.0);
  const up = await rec.center(upd);
  await rec.moveTo(up.x, up.y, 1.0);
  await rec.hold(2.0);

  // ---------------------------------------------------------------- 3. Compte joueur et newsletter
  await chapter(3, "Compte joueur et newsletter", async () => {
    await rec.goto("/compte/inscription");
  });
  cap("Un compte Kalyos unique pour tous les jeux : on le crée en quelques champs.");
  await rec.type(page.getByLabel(fr.auth.email, { exact: true }), `joueuse-${tag}@kalyos.test`, { cps: 20 });
  await rec.type(page.getByLabel(fr.auth.displayName, { exact: true }), "Joueuse", { cps: 14 });
  await rec.type(page.getByLabel(fr.auth.passwordMin(12)), "mot-de-passe-demo", { cps: 20 });
  cap("Le consentement est explicite : la case n'est jamais précochée.");
  await rec.click(page.getByLabel(new RegExp(fr.auth.consentLink)));
  await rec.hold(0.8);
  await rec.click(page.getByRole("button", { name: fr.auth.createAccount }), {
    after: () => expect(page).toHaveURL(/\/compte$/).then(() => rec.settle()),
  });
  cap("Dans son compte, le joueur s'abonne à la newsletter : un e-mail de confirmation (double opt-in).");
  await rec.hold(1.2);
  await expect(page.getByRole("heading", { name: fr.account.subsTitle })).toBeVisible();
  await rec.click(page.getByRole("checkbox").first());
  await rec.click(page.getByRole("button", { name: fr.newsletter.subscribeTo(fr.newsletter.studioList) }));
  await expect(page.getByRole("list", { name: fr.account.mySubs })).toContainText(fr.account.subPending);
  await rec.hold(2.2);

  // ---------------------------------------------------------------- 4. Admin : connexion, jeux
  await chapter(4, "Admin : connexion, jeux", async () => {
    await page.context().clearCookies(); // le joueur se déconnecte : on repart d'un navigateur sans session
    await rec.goto("/admin/connexion");
  });
  cap("L'admin Kalyos est protégée : une connexion par membre du studio, selon son rôle.");
  await rec.type(page.getByLabel(a.common.emailAddress), "owner@e2e.test", { cps: 16 });
  await rec.type(page.getByLabel(a.common.password), E2E_PASSWORD, { cps: 22 });
  await rec.click(page.getByRole("button", { name: a.login.submit }), {
    after: () => expect(page).toHaveURL(/\/admin$/).then(() => rec.settle()),
  });
  await rec.hold(1.2);
  cap("Gestion des jeux : liste, création, publication.");
  await page.goto("/admin/jeux?capture=1");
  await rec.settle();
  await rec.hold(1.6);
  await rec.click(page.getByRole("link", { name: a.games.create }).first(), {
    after: () => rec.settle(),
  });
  const gameName = `Jeu Démo ${tag}`;
  const slug = `demo-jeu-${tag}`;
  cap("On renseigne le nom et le genre, puis on publie.");
  await rec.type(page.getByLabel(a.common.name, { exact: true }), gameName, { cps: 18 });
  await page.getByLabel(a.games.form.slug).fill(slug);
  await page.getByLabel(a.games.form.pitch).fill("Un jeu créé pendant la démo");
  await rec.type(page.getByLabel(a.games.form.genre), "Aventure", { cps: 14 });
  await rec.click(page.getByLabel(a.games.form.published));
  await rec.click(page.getByRole("button", { name: a.games.form.create }), {
    after: () => expect(page).toHaveURL(/\/admin\/jeux$/).then(() => rec.settle()),
  });
  await rec.hold(1.6);

  // ---------------------------------------------------------------- 5. Release GitHub -> changelog
  await chapter(5, "Admin : sortir une mise à jour", async () => {
    await page.goto("/admin/jeux?capture=1");
    await rec.settle();
    await page.getByRole("link", { name: a.games.editLabel("Ascendrya") }).click();
    await rec.settle();
  });
  cap("Chaque jeu est relié à un dépôt GitHub : ici, celui d'Ascendrya.");
  const repo = page.getByLabel(a.games.form.githubRepo);
  await rec.reveal(repo, 1.2);
  const rp = await rec.center(repo);
  await rec.moveTo(rp.x, rp.y, 1.0);
  await rec.hold(1.6);
  cap("Quand une release est publiée, GitHub appelle le site : ce webhook est simulé ici, signé comme le vrai.");
  const sig = signedRelease("v10.40.0", ["Nouvelle zone : le Sanctuaire", "Équilibrage des prestiges"], 200040001).signature;
  const lines = [
    "POST /api/webhooks/github",
    "X-GitHub-Event: release",
    `X-Hub-Signature-256: ${sig.slice(0, 23)}…`,
    '{ "action": "published", "release": { "tag_name": "v10.40.0" } }',
    "→ 200 OK  ·  changelog publié",
  ];
  let status = 0;
  for (let i = 0; i < lines.length; i++) {
    if (i === lines.length - 1) {
      status = await postRelease(page, "v10.40.0", ["Nouvelle zone : le Sanctuaire", "Équilibrage des prestiges"], 200040001);
      expect(status).toBe(200);
    }
    await rec.play(0.7, () => ({ panel: { title: "Webhook GitHub (simulé)", lines, shown: i + 1 } }));
  }
  await rec.play(1.6, () => ({ panel: { title: "Webhook GitHub (simulé)", lines, shown: lines.length } }));
  cap("Résultat : le changelog est publié sur la page du jeu, avec la mise à jour proposée.");
  await rec.goto("/jeux/ascendrya");
  await expect(page.getByText("v10.40.0").first()).toBeVisible();
  await rec.reveal(page.getByRole("heading", { level: 2, name: fr.games.changelog }), 1.0);
  await rec.hold(3.0);

  // ---------------------------------------------------------------- 6. Préinscriptions Ascendrya
  await chapter(6, "Préinscriptions Ascendrya", async () => {
    await rec.goto("/admin/ascendrya");
    await expect(page.getByTestId("stat-total")).toHaveText("60");
  });
  cap("L'admin Kalyos lit les préinscriptions d'Ascendrya depuis l'admin du jeu (serveur simulé).");
  await rec.hold(2.2);
  cap("Total, évolution et dernières inscriptions, sans quitter Kalyos.");
  await rec.scrollTo({ y: 520 }, 2.2);
  await rec.hold(1.6);

  // ---------------------------------------------------------------- 7. Crashs par version
  await chapter(7, "Crashs par version", async () => {
    await rec.goto("/admin/jeux");
    await page.getByRole("link", { name: a.games.editLabel(gameName) }).click();
    await rec.settle();
  });
  cap("Chaque jeu a une clé d'ingestion pour le Crash Reporter d'Unreal.");
  await rec.click(page.getByRole("button", { name: a.games.crashKey.generate }));
  const key = (await page.getByTestId("ingest-key").textContent())!.trim();
  await rec.hold(1.4);
  cap("Deux rapports de test arrivent (simulés) : versions 1.0.0 et 1.1.0.");
  const q = "AppID=kalyos&AppVersion=1.0.0&AppEnvironment=Production&UploadType=crashreports&UserID=anon";
  const c1 = await request.post(`/api/crash/unreal/${slug}?${q}&key=${key}`, {
    data: sampleCrashArchive({ guid: `UE4CC-Windows-video-${tag}`, errorMessage: "Access violation (démo)" }),
  });
  expect(c1.status()).toBe(200);
  const otherStack = defaultStack("0x00007ff7cafe0000", "9f9f9f").map((l) => l.replace(/KalyosGame-Win64-Shipping/g, "KalyosGame-Win64-Debug"));
  const c2 = await request.post(`/api/crash/unreal/${slug}?${q.replace("1.0.0", "1.1.0")}&key=${key}`, {
    data: sampleCrashArchive({ guid: `UE4CC-Windows-video2-${tag}`, errorMessage: "Assertion failed (démo)", callStack: otherStack }),
  });
  expect(c2.status()).toBe(200);
  await rec.hold(1.0);
  await page.goto("/admin/crashs?capture=1");
  await rec.settle();
  cap("Les crashs sont regroupés par version : on voit d'un coup d'œil quelle release pose problème.");
  await rec.click(page.getByLabel(a.common.game), {
    action: () => page.getByLabel(a.common.game).selectOption({ label: gameName }).then(() => undefined),
  });
  await rec.click(page.getByRole("button", { name: a.common.filter }), { after: () => rec.settle() });
  await expect(page.getByTestId("by-version")).toBeVisible();
  await rec.hold(2.0);
  cap("Un groupe s'ouvre sur sa pile d'appels.");
  await rec.click(page.getByRole("link", { name: new RegExp(`^${a.crashes.crash} : `) }).first(), { after: () => rec.settle() });
  await expect(page.getByTestId("call-stack")).toBeVisible();
  await rec.reveal(page.getByTestId("call-stack"), 1.2);
  await rec.hold(1.8);

  // ---------------------------------------------------------------- 8. Localize
  await chapter(8, "Localize : traduire les textes", async () => {
    await rec.goto("/admin/localize");
  });
  cap("Kalyos Localize traduit les fichiers de textes d'un jeu Unreal.");
  await rec.type(page.getByLabel(a.localize.create.name), "Projet démo", { cps: 14 });
  await rec.click(page.getByRole("button", { name: a.localize.create.submit }), { after: () => rec.settle() });
  await expect(page.getByRole("heading", { name: "Projet démo" })).toBeVisible();
  cap("On importe un fichier CSV exporté d'Unreal.");
  const file = page.locator("#file");
  await rec.click(file, {
    action: () => file.setInputFiles({ name: "Game.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") }),
  });
  await rec.click(page.getByRole("button", { name: a.localize.upload.submit }));
  await expect(page.getByRole("status")).toContainText(a.localize.upload.done.replace(/\.$/, ""));
  await rec.hold(1.2);
  await rec.click(page.getByRole("link", { name: "Game.csv" }), { after: () => rec.settle() });
  cap("La traduction passe par un traducteur (factice ici) et une confirmation explicite.");
  await rec.click(page.getByRole("button", { name: a.localize.translate.button }));
  await expect(page.getByRole("group", { name: a.localize.translate.confirmGroup })).toBeVisible();
  await rec.hold(1.0);
  await rec.click(page.getByRole("button", { name: a.localize.translate.confirm }));
  await expect(page.getByLabel(a.localize.entry.stateOf("Menu_Gate"))).toHaveValue("traduit-ia");
  cap("Chaque ligne garde son état : « traduit-ia », à relire avant l'export.");
  await rec.hold(2.2);

  // ---------------------------------------------------------------- 9. Tableau de bord
  await chapter(9, "Tableau de bord", async () => {
    await rec.goto("/admin");
    await expect(page.getByTestId("block-players")).toBeVisible();
  });
  cap("Le tableau de bord réunit joueurs actifs, préinscriptions, crashs et releases.");
  await rec.hold(2.0);
  await rec.scrollTo({ y: 480 }, 2.4);
  cap("Les chiffres de cette vidéo sont des données de démonstration.");
  await rec.hold(2.0);

  // ---------------------------------------------------------------- 10. Site en anglais
  await chapter(10, "Site en anglais", async () => {
    await rec.goto("/jeux");
  });
  cap("Le site public existe en français et en anglais : le sélecteur de langue est dans l'en-tête.");
  await rec.hold(1.4);
  await rec.click(page.getByTestId("language-switcher"), { after: () => expect(page).toHaveURL(/\/en\/jeux$/).then(() => rec.settle()) });
  await expect(page.getByRole("heading", { level: 1, name: en.games.title })).toBeVisible();
  cap("Le choix de langue est mémorisé, et les pages de jeu suivent.");
  await rec.hold(1.2);
  await rec.click(page.getByRole("link", { name: /Ascendrya/ }).first(), {
    after: () => expect(page).toHaveURL(/\/en\/jeux\/ascendrya$/).then(() => rec.settle()),
  });
  await rec.hold(2.6);

  const res = await rec.finish();
  console.log(`DEMO ${res.frames} images, ${res.seconds.toFixed(2)} s`);
  console.log("CHAPITRES " + chapters.map((c) => `${c.n}@${c.start.toFixed(1)}s`).join(" "));
  expect(res.seconds).toBeGreaterThanOrEqual(90);
  expect(res.seconds).toBeLessThanOrEqual(150);
});
