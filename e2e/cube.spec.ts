import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

const localChromium = "/opt/pw-browsers/chromium";
const BASE = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
/** Rendu WebGL logiciel : disponible dans Chromium headless sans GPU. */
const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
/** Total de segments de la piste : 5 faces + 0,6 de pause (voir src/lib/cube/scroll.ts). */
const SEGMENTS = 5.6;

function launch(args: string[] = []): Promise<Browser> {
  return chromium.launch({ executablePath: existsSync(localChromium) ? localChromium : undefined, args });
}

/** Fait défiler la piste du cube vers `segment` (0 à 4 = faces, 5 = scène intérieure). */
async function scrollToSegment(page: Page, segment: number) {
  await page.evaluate(
    ([seg, total]) => {
      const track = document.querySelector<HTMLElement>(".cube-track")!;
      const top = track.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top + (seg / total) * (track.offsetHeight - window.innerHeight));
    },
    [segment, SEGMENTS] as const,
  );
}

/** Centre de la case (colonne, rangée) de la grille 3 x 2 des panneaux, dans la page. */
async function panelPoint(page: Page, col: number, row: number) {
  const canvas = page.locator(".cube-canvas");
  const box = (await canvas.boundingBox())!;
  const [x = 0, y = 0, w = 0, h = 0] = ((await canvas.getAttribute("data-panels")) ?? "").split(" ").map(Number);
  return { x: box.x + x + (w * (2 * col + 1)) / 6, y: box.y + y + (h * (2 * row + 1)) / 4 };
}

async function open3d(browser: Browser, path = "/?render=3d") {
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  await page.goto(BASE + path);
  const home = page.locator("[data-render-mode]");
  await expect(home).toHaveAttribute("data-render-ready", "true");
  return { page, home };
}

test.describe("Cube Kalyos en 3D (WebGL logiciel)", () => {
  test.setTimeout(120_000);

  test("le scroll change data-cube-face de 0 à 4, puis la scène intérieure apparaît", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser);
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      await expect(page.locator("canvas")).toHaveCount(1);
      await expect(page.locator(".cube-canvas")).toHaveAttribute("aria-hidden", "true");
      await expect(page.getByRole("heading", { level: 1, name: "Kalyos" })).toBeVisible();
      await expect(home).toHaveAttribute("data-cube-face", "0");
      await expect(home).toHaveAttribute("data-cube-inside", "false");
      for (let face = 1; face <= 4; face++) {
        await scrollToSegment(page, face);
        await expect(home).toHaveAttribute("data-cube-face", String(face));
        await expect(home).toHaveAttribute("data-cube-inside", "false");
        await expect(page.locator(".cube-counter-num")).toHaveText(`0${face + 1} / 05`);
      }
      await scrollToSegment(page, 5);
      await expect(home).toHaveAttribute("data-cube-inside", "true");
      await expect(home).toHaveAttribute("data-cube-face", "4");
      await expect(page.getByText("À l'intérieur", { exact: true }).first()).toBeVisible();
      // Au retour en arrière, on ressort du cube.
      await scrollToSegment(page, 2);
      await expect(home).toHaveAttribute("data-cube-inside", "false");
      await expect(home).toHaveAttribute("data-cube-face", "2");
    } finally {
      await browser.close();
    }
  });

  test("clavier et lecteur d'écran : flèches, pastilles, contenu HTML réel des faces", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser);
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      // Tout le contenu des faces existe en HTML réel (masqué visuellement, jamais aria-hidden).
      const region = page.getByRole("region", { name: "Contenu des sections" });
      await expect(region.getByRole("heading", { level: 2, name: "Le studio" })).toBeAttached();
      await expect(region.getByRole("heading", { level: 2, name: "Nos jeux" })).toBeAttached();
      await expect(region.getByRole("heading", { level: 2, name: "Presse" })).toBeAttached();
      await expect(region.getByRole("heading", { level: 2, name: "La newsletter du studio" })).toBeAttached();
      await expect(region.getByRole("link", { name: /Ascendrya/ })).toBeAttached();

      await page.keyboard.press("ArrowRight");
      await expect(home).toHaveAttribute("data-cube-face", "1");
      await page.keyboard.press("ArrowRight");
      await expect(home).toHaveAttribute("data-cube-face", "2");
      await page.keyboard.press("ArrowLeft");
      await expect(home).toHaveAttribute("data-cube-face", "1");
      await page.getByRole("button", { name: "Aller à la face : Presse" }).click();
      await expect(home).toHaveAttribute("data-cube-face", "3");
      await expect(page.locator(".cube-cta")).toHaveText("Ouvrir l'espace presse");
      await expect(page.locator(".cube-cta")).toBeVisible();
      // Défilement vers la face Presse terminé : sinon sa fin ramène le cube sur la face 3 après le focus (lent en CI).
      await page.waitForTimeout(1200);

      // Le focus d'un contenu réel fait pivoter le cube vers sa face et rend le contenu visible.
      await page.locator(".cube-a11y-section[data-face-index='1'] a").first().focus();
      await expect(home).toHaveAttribute("data-cube-face", "1");
      await expect(page.locator(".cube-a11y-section[data-face-index='1'] a").first()).toBeVisible();
    } finally {
      await browser.close();
    }
  });

  test("clic sur un jeu de la scène intérieure : ouvre sa fiche", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser);
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      // Seule l'adresse est vérifiée : la fiche a ses propres essais.
      await page.route("**/jeux/ascendrya**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<h1>Fiche</h1>" }));
      await scrollToSegment(page, 5);
      await expect(home).toHaveAttribute("data-cube-inside", "true");
      await page.waitForTimeout(1500); // laisse la caméra se poser
      const { x, y } = await panelPoint(page, 0, 0);
      await page.mouse.click(x, y);
      await expect(page).toHaveURL(/\/jeux\/ascendrya$/);
    } finally {
      await browser.close();
    }
  });

  test("clic sur un dossier : Ghostline et NORDLYS sur place ; Retour du navigateur et Échap remontent", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser);
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      const canvas = page.locator(".cube-canvas");
      const title = page.locator(".cube-level .level-title");
      await scrollToSegment(page, 5);
      await expect(home).toHaveAttribute("data-cube-inside", "true");
      await page.waitForTimeout(1500);
      await expect(title).toHaveText("Nos jeux");
      await page.locator("canvas").evaluate((el) => (el.dataset.scene = "initiale"));
      // Le dossier est le troisième élément : en haut à droite.
      const { x, y } = await panelPoint(page, 2, 0);
      await page.mouse.click(x, y);
      await expect(page).toHaveURL(/dossier=jeux-de-voitures/);
      await expect(title).toHaveText("Jeux de voitures");
      await expect(canvas).toHaveAttribute("data-items", /^ghostline nordlys/);
      await expect(page.locator("canvas")).toHaveAttribute("data-scene", "initiale"); // la scène n'est pas recréée
      await expect(home).toHaveAttribute("data-cube-inside", "true");

      await page.goBack();
      await expect(title).toHaveText("Nos jeux");
      await expect(canvas).toHaveAttribute("data-items", /jeux-de-voitures/);
      await page.goForward();
      await expect(title).toHaveText("Jeux de voitures");
      await page.keyboard.press("Escape");
      await expect(page).not.toHaveURL(/dossier=/);
      await expect(title).toHaveText("Nos jeux");
    } finally {
      await browser.close();
    }
  });

  test("lien direct vers un dossier : la scène commence à l'intérieur ; « Retour » remonte", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser, "/?render=3d&dossier=jeux-de-voitures");
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      await expect(home).toHaveAttribute("data-cube-inside", "true");
      await expect(page.locator(".cube-canvas")).toHaveAttribute("data-items", /^ghostline nordlys/);
      await page.locator(".cube-level").getByRole("link", { name: "Retour" }).click();
      await expect(page).toHaveURL(/\/\?render=3d$/);
      await expect(page.locator(".cube-level .level-title")).toBeFocused();
      await expect(home).toHaveAttribute("data-cube-inside", "true");
    } finally {
      await browser.close();
    }
  });

  for (const [lang, path, studio, label] of [
    ["fr", "/?render=3d", "/studio", "En savoir plus sur le studio"],
    ["en", "/en?render=3d", "/en/studio", "Learn more about the studio"],
  ] as const) {
    test(`face 02 « Studio » (${lang}) : le lien « ${label} » et un clic sur la face mènent à ${studio}`, async () => {
      const browser = await launch(GL_ARGS);
      try {
        const { page, home } = await open3d(browser, path);
        test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
        await scrollToSegment(page, 1);
        await expect(home).toHaveAttribute("data-cube-face", "1");
        const cta = page.locator(".cube-cta");
        await expect(cta).toHaveText(label);
        await expect(cta).toHaveAttribute("href", studio);
        await cta.click();
        await expect(page).toHaveURL(new RegExp(`${studio}$`));

        // Le texte « → … » est peint dans la texture de la face : un clic sur la face elle-même navigue aussi.
        await page.goto(BASE + path);
        await expect(home).toHaveAttribute("data-render-ready", "true");
        await scrollToSegment(page, 1);
        await expect(home).toHaveAttribute("data-cube-face", "1");
        await page.waitForTimeout(1200); // rotation terminée
        const box = (await page.locator(".cube-canvas").boundingBox())!;
        await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
        await expect(page).toHaveURL(new RegExp(`${studio}$`));
      } finally {
        await browser.close();
      }
    });
  }

  test("molette : un petit cran avance d'une face, une rafale de trackpad n'avance que d'une face", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser);
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      await scrollToSegment(page, 0);
      await expect(home).toHaveAttribute("data-cube-face", "0");
      // Petit cran : trois deltas de 5 px.
      for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 5);
      await expect(home).toHaveAttribute("data-cube-face", "1");
      await page.waitForTimeout(800);
      // Rafale de trackpad : 40 deltas de 30 px toutes les 16 ms, émis dans la page. Via page.mouse.wheel, chaque delta
      // attend un aller-retour et une image en WebGL logiciel (> 160 ms en CI) : on simulait des crans séparés, pas une rafale.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            let n = 0;
            const tick = () => {
              window.dispatchEvent(new WheelEvent("wheel", { deltaY: 30, deltaMode: 0, cancelable: true }));
              if (++n < 40) setTimeout(tick, 16);
              else resolve();
            };
            tick();
          }),
      );
      await expect(home).toHaveAttribute("data-cube-face", "2");
      await page.waitForTimeout(1200);
      await expect(home).toHaveAttribute("data-cube-face", "2");
      // Vers le haut : face précédente.
      await page.mouse.wheel(0, -40);
      await expect(home).toHaveAttribute("data-cube-face", "1");
    } finally {
      await browser.close();
    }
  });

  /** Arrêt du cube, en segments de piste (0 à 4 = faces, 5 = scène intérieure), d'après le défilement réel. */
  const segment = (page: Page) =>
    page.evaluate((total) => {
      const track = document.querySelector<HTMLElement>(".cube-track")!;
      return (-track.getBoundingClientRect().top / (track.offsetHeight - window.innerHeight)) * total;
    }, SEGMENTS);

  test("retour depuis un jeu : le cube reprend à l'intérieur, pas à moitié ouvert, et la molette en sort", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser);
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      await page.route("https://ascendrya.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Ascendrya</title>" }));
      await scrollToSegment(page, 5);
      await expect(home).toHaveAttribute("data-cube-inside", "true");
      await page.evaluate(() => window.location.assign("https://ascendrya.com/"));
      await page.waitForURL("https://ascendrya.com/**");
      await page.goBack();
      await expect(page.locator(".cube-canvas canvas")).toBeAttached();
      await expect(home).toHaveAttribute("data-cube-inside", "true");
      expect(await segment(page)).toBeCloseTo(5, 1);
      await page.mouse.move(400, 300);
      await page.mouse.wheel(0, -120);
      await expect(home).toHaveAttribute("data-cube-face", "4");
      await expect.poll(() => segment(page)).toBeCloseTo(4, 1);
    } finally {
      await browser.close();
    }
  });

  test("panneau d'inscription : la molette arrivée au bout n'entraîne pas la page, et le cube répond une fois fermé", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const { page, home } = await open3d(browser);
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      await scrollToSegment(page, 4);
      await expect(home).toHaveAttribute("data-cube-face", "4");
      await page.locator(".cube-cta").click();
      await expect(page.locator(".cube-a11y")).toHaveAttribute("data-open", "true");
      await expect.poll(() => segment(page)).toBeCloseTo(4, 1);
      await page.mouse.move(640, 700);
      for (let i = 0; i < 25; i++) await page.mouse.wheel(0, 400);
      await page.waitForTimeout(600);
      expect(await segment(page)).toBeCloseTo(4, 1);
      await page.locator(".cube-close").click();
      await page.mouse.move(400, 300);
      await page.mouse.wheel(0, -120);
      await expect(home).toHaveAttribute("data-cube-face", "3");
    } finally {
      await browser.close();
    }
  });

  test("aucune violation CSP ni erreur de page en 3D", async () => {
    const browser = await launch(GL_ARGS);
    try {
      const page = await browser.newPage();
      const violations: string[] = [];
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.text().includes("Content Security Policy")) violations.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(e.message));
      await page.exposeFunction("__cspViolation", (d: string) => violations.push(d));
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (e) => {
          (window as unknown as { __cspViolation: (d: string) => void }).__cspViolation(`${e.violatedDirective} ${e.blockedURI}`);
        });
      });
      await page.goto(`${BASE}/?render=3d`);
      const home = page.locator("[data-render-mode]");
      await expect(home).toHaveAttribute("data-render-ready", "true");
      test.skip((await home.getAttribute("data-render-mode")) !== "3d", "WebGL indisponible dans ce navigateur");
      await scrollToSegment(page, 5);
      await expect(home).toHaveAttribute("data-cube-inside", "true");
      await page.waitForLoadState("networkidle");
      expect(violations).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
});

test.describe("Mode dégradé et transitions", () => {
  test("?render=lite : version 2D empilée, aucun canvas, mêmes contenus", async ({ page }) => {
    await page.goto("/?render=lite");
    const home = page.locator("[data-render-mode]");
    await expect(home).toHaveAttribute("data-render-ready", "true");
    await expect(home).toHaveAttribute("data-render-mode", "lite");
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator(".cube-face-card")).toHaveCount(4);
    await expect(page.getByRole("heading", { level: 1, name: "Kalyos" })).toBeVisible();
    for (const name of ["Le studio", "Nos jeux", "Presse", "La newsletter du studio"]) {
      await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    }
    await expect(page.locator("[data-cube-face]")).toHaveCount(0);
  });

  test("reduced-motion : version légère et aucune transition de page", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-mode", "lite");
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Studio" }).click();
    await expect(page).toHaveURL(/\/studio$/);
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Presse" }).click();
    await expect(page).toHaveURL(/\/presse$/);
    expect(await page.evaluate(() => document.documentElement.dataset.cubeTransitions ?? null)).toBeNull();
    expect(await page.evaluate(() => document.documentElement.dataset.cubeTransition ?? null)).toBeNull();
    await expect(page.locator("#contenu")).not.toHaveClass(/cube-page-enter/);
  });

  test("transition de page en cube : accueil -> studio -> presse -> accueil", async ({ page }) => {
    await page.goto("/?render=lite");
    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    await nav.getByRole("link", { name: "Studio" }).click();
    await expect(page).toHaveURL(/\/studio$/);
    await expect(page.getByRole("heading", { level: 1, name: "Le studio" })).toBeVisible();
    await nav.getByRole("link", { name: "Presse" }).click();
    await expect(page).toHaveURL(/\/presse$/);
    await expect(page.getByRole("heading", { level: 1, name: "Presse" })).toBeVisible();
    await nav.getByRole("link", { name: "Accueil" }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await page.evaluate(() => document.documentElement.dataset.cubeTransitions)).toBe("3");
    // La transition est terminée : plus d'état « en cours » ni de nom de transition résiduel.
    await expect(page.locator("html")).not.toHaveAttribute("data-cube-transition", /.+/);
  });

  test("une transition dure au plus 600 ms", async ({ page }) => {
    // Relève la durée des animations « cube » réellement lancées (View Transitions ou repli CSS 3D).
    await page.addInitScript(() => {
      const w = window as unknown as { __cubeDurations: number[] };
      w.__cubeDurations = [];
      const poll = () => {
        for (const a of document.getAnimations()) {
          const name = (a as CSSAnimation).animationName ?? "";
          if (name.startsWith("cube-")) w.__cubeDurations.push(Number(a.effect?.getComputedTiming().duration ?? 0));
        }
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    });
    await page.goto("/?render=lite");
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Studio" }).click();
    await expect(page).toHaveURL(/\/studio$/);
    await page.waitForFunction(() => (window as unknown as { __cubeDurations: number[] }).__cubeDurations.length > 0);
    const durations = await page.evaluate(() => (window as unknown as { __cubeDurations: number[] }).__cubeDurations);
    expect(Math.max(...durations)).toBeGreaterThan(0);
    expect(Math.max(...durations)).toBeLessThanOrEqual(600);
  });
});
