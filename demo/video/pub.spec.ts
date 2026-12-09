import { expect, test, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "../../playwright.config";
import { getDictionary } from "../../src/i18n";
import { clamp, ease, lerp, newCapturePage, Recorder } from "./engine";
import type { OverlayState } from "./overlay";
import { seedChangelog } from "./seed";
import { cubeTurn, newTransitionPage } from "./transition";

// Vidéo « pub » : 25 à 40 s, plans courts, caméra dans le cube, quarts de tour de cube entre les plans.
// Aucune promesse : ni date, ni chiffre, ni « disponible maintenant ». Pas de musique (droits).
const fr = getDictionary("fr");
const a = fr.admin;
const SITE_URL = process.env.VIDEO_SITE_URL ?? "kalyos.example"; // à remplacer par l'adresse définitive
const OUT = process.env.VIDEO_OUT ?? "docs/demo";
const KEYS = `${OUT}/pub`;

type Shot = {
  name: string;
  seconds: number;
  setup: (page: Page) => Promise<void>;
  /** État du calque pour l'image `t` (secondes depuis le début du plan). */
  at: (t: number, p: number) => OverlayState;
  /** Capture clé PNG prise à cet instant (s). */
  key?: { file: string; t: number };
};

const cube = (pos: number, zoom: number, mx: number, my: number): OverlayState => ({ cube: { pos, zoom, mx, my }, hideHud: true });
const title = (text: string, t: number, t0: number, dur: number, veil = 0.3): Partial<OverlayState> =>
  t >= t0 ? { title: { text, p: clamp((t - t0) / dur), veil } } : {};

async function home(page: Page) {
  await page.goto("/?render=3d&capture=1");
  await expect(page.locator("[data-render-mode]")).toHaveAttribute("data-render-mode", "3d", { timeout: 60_000 });
  await expect(page.locator("canvas")).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(500);
}
const goto = (path: string) => async (page: Page) => {
  await page.goto(path + (path.includes("?") ? "&" : "?") + "capture=1");
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(300);
};

const shots: Shot[] = [
  {
    name: "logo",
    seconds: 2.5,
    setup: home,
    at: (t, p) => ({ ...cube(lerp(0, 0.3, ease(p)), 0, lerp(-1.1, 0.9, ease(p)), lerp(0.7, -0.2, ease(p))), ...title("Un studio.", t, 0.15, 2.2) }),
    key: { file: "01-un-studio.png", t: 1.3 },
  },
  {
    name: "rotation-1",
    seconds: 2.0,
    setup: home,
    at: (_t, p) => cube(lerp(0.4, 2.0, ease(p)), 0, lerp(0.8, -0.8, p), lerp(-0.3, 0.5, p)),
    key: { file: "02-rotation.png", t: 1.0 },
  },
  {
    name: "rotation-2",
    seconds: 2.0,
    setup: home,
    at: (_t, p) => cube(lerp(2.0, 3.3, ease(p)), 0, lerp(-0.7, 0.9, p), lerp(0.4, -0.4, p)),
  },
  {
    name: "entree",
    seconds: 2.5,
    setup: home,
    at: (_t, p) => cube(lerp(3.3, 4, clamp(p / 0.4)), ease(clamp((p - 0.1) / 0.85)), lerp(0.5, 0, p), lerp(-0.3, 0, p)),
  },
  {
    name: "interieur",
    seconds: 3.0,
    setup: home,
    at: (t, p) => ({ ...cube(4, lerp(1, 1.1, ease(p)), lerp(-0.6, 0.6, p), lerp(0.2, -0.2, p)), ...title("Des mondes.", t, 0.2, 2.6, 0.55) }),
    key: { file: "03-des-mondes.png", t: 1.6 },
  },
  {
    name: "zoom-jeu",
    seconds: 2.0,
    setup: home,
    at: (_t, p) => cube(4, lerp(1.1, 1.42, ease(p)), lerp(0.6, -0.9, ease(p)), lerp(-0.2, 0.7, ease(p))),
    key: { file: "04-zoom-dans-la-scene.png", t: 1.4 },
  },
  {
    name: "page-jeu",
    seconds: 2.2,
    setup: goto("/jeux/ascendrya"),
    at: (_t, p) => ({ scrollY: lerp(0, 430, ease(p)), demoTag: true }),
  },
  {
    name: "compte",
    seconds: 2.4,
    setup: async (page) => {
      await goto("/compte/inscription")(page);
      await page.getByLabel(fr.auth.email, { exact: true }).fill("joueuse@kalyos.example");
      await page.getByLabel(fr.auth.displayName, { exact: true }).fill("Joueuse");
    },
    at: (t, p) => ({ scrollY: lerp(0, 60, ease(p)), demoTag: true, ...title("Un seul compte.", t, 0.1, 2.2, 0.6) }),
    key: { file: "05-un-seul-compte.png", t: 1.4 },
  },
  {
    name: "admin",
    seconds: 2.2,
    setup: goto("/admin"),
    at: (_t, p) => ({ scrollY: lerp(0, 380, ease(p)), demoTag: true }),
  },
  {
    name: "anglais",
    seconds: 1.8,
    setup: goto("/en/jeux"),
    at: (_t, p) => ({ scrollY: lerp(0, 120, ease(p)), demoTag: true }),
  },
];
const END_SECONDS = 3.0;

test("vidéo pub : plans courts, cube, titres, quarts de tour", async ({ browser, baseURL }) => {
  const { page } = await newCapturePage(browser, baseURL!);
  const tp = await newTransitionPage(browser);

  await seedChangelog(baseURL!, browser); // hors image : la page du jeu a un changelog
  // Hors image : connexion à l'admin pour les plans « admin ».
  await page.goto("/admin/connexion");
  await page.getByLabel(a.common.emailAddress).fill("owner@e2e.test");
  await page.getByLabel(a.common.password).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: a.login.submit }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const rec = new Recorder(page, `${OUT}/kalyos-pub.mp4`, { maxrate: "3000k" });
  const TURN = 12;

  // Affiche : la scène intérieure avec le titre de l'affiche (image fixe, hors vidéo).
  await home(page);
  await rec.snapshotPng(`${OUT}/kalyos-pub-affiche.png`, {
    ...cube(4, 1.06, 0.3, 0),
    hideHud: true,
    poster: { kicker: "Kalyos · le studio", title: "Un studio.\nDes mondes.", sub: "Une vidéo de présentation : le site, le cube, les jeux, le compte joueur." },
  });

  const stats: string[] = [];
  for (let k = 0; k < shots.length; k++) {
    const s = shots[k]!;
    await s.setup(page);
    if (k > 0) {
      const prev = rec.last!;
      const first = await rec.render(s.at(0, 0));
      await cubeTurn(rec, tp, prev, first, TURN);
    }
    const keyI = s.key ? Math.round(s.key.t * 30) : -1;
    await rec.play(s.seconds, (p, i) => {
      if (i === keyI) rec.pendingPng = `${KEYS}/${s.key!.file}`;
      return s.at(i / 30, p);
    });
    stats.push(`${s.name}:${s.seconds}s`);
  }

  // Carton final : logo et adresse (à remplacer).
  const prev = rec.last!;
  const endState = (p: number): OverlayState => ({ end: { url: SITE_URL, p }, hideHud: true });
  await goto("/")(page); // fond neutre, masqué par le carton
  await cubeTurn(rec, tp, prev, await rec.render(endState(0)), TURN);
  await rec.play(END_SECONDS, (p, i) => {
    if (i === 62) rec.pendingPng = `${KEYS}/06-logo-et-adresse.png`;
    return endState(p);
  });

  const res = await rec.finish();
  console.log(`PUB ${res.frames} images, ${res.seconds.toFixed(2)} s (${stats.join(" ")})`);
  expect(res.seconds).toBeGreaterThanOrEqual(25);
  expect(res.seconds).toBeLessThanOrEqual(40);
});
