import { spawn, type ChildProcessByStdio } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Writable } from "node:stream";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { installOverlay, type OverlayState } from "./overlay";

/**
 * Moteur de rendu image par image. Le temps est celui de la vidéo (n° d'image / FPS), jamais celui de l'horloge :
 * entre deux images, le navigateur peut mettre une seconde à dessiner (WebGL logiciel), la vidéo reste fluide.
 * Le site tourne en mode capture (`?capture=1`, E2E_TEST_ROUTES=1 : animations figées, cube dessiné sur demande).
 */
export const FPS = 30;
export const VIEW = { width: 1280, height: 720 };
export const SCALE = 1.5; // 1280 x 720 px CSS x 1,5 = 1920 x 1080 : l'interface reste lisible en vidéo.
export const OUT_SIZE = { width: 1920, height: 1080 };

export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export async function newCapturePage(browser: Browser, baseURL: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL, viewport: VIEW, deviceScaleFactor: SCALE, locale: "fr-FR" });
  await context.addInitScript(installOverlay);
  const page = await context.newPage();
  return { context, page };
}

/** `/chemin` -> `/chemin?capture=1` (ou `&capture=1`). */
export const withCapture = (path: string) => path + (path.includes("?") ? "&" : "?") + "capture=1";

export type Stats = { frames: number; seconds: number };

export class Recorder {
  frameNo = 0;
  state: OverlayState = {};
  cursor = { x: 640, y: 380 };
  private ff: ChildProcessByStdio<Writable, null, null>;
  private ffDone: Promise<void>;
  /** Dernière image encodée (JPEG), pour les transitions. */
  last: Buffer | null = null;
  /** Durée totale prévue (s) pour le filet d'avancement ; 0 = pas de filet. */
  total = 0;

  constructor(
    public page: Page,
    private file: string,
    opts: { maxrate?: string } = {},
  ) {
    mkdirSync(dirname(file), { recursive: true });
    this.ff = spawn(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "pipe:0",
        // Léger débruitage temporel (le fond du site est grené, ce qui gonfle le fichier sans rien apporter), puis mise à l'échelle.
        "-vf", `hqdn3d=3:2:6:5,scale=${OUT_SIZE.width}:${OUT_SIZE.height}:flags=lanczos`,
        "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p",
        // CRF 20 plafonné en débit (VBV) : tient la taille visée quand une scène 3D en mouvement demande beaucoup de bits.
        ...(opts.maxrate ? ["-maxrate", opts.maxrate, "-bufsize", `${parseInt(opts.maxrate) * 2}k`] : []),
        "-r", String(FPS), "-fps_mode", "cfr", "-g", "60", "-movflags", "+faststart", file,
      ],
      { stdio: ["pipe", "inherit", "inherit"] },
    );
    this.ffDone = new Promise((resolve, reject) => {
      this.ff.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg a quitté avec le code ${code}`))));
      this.ff.on("error", reject);
    });
    this.ff.stdin.on("error", () => undefined);
  }

  get time(): number {
    return this.frameNo / FPS;
  }

  /** Pose l'état du calque, le temps de capture et le scroll, puis renvoie le JPEG de la page. */
  async render(extra: OverlayState = {}, opts: { quality?: number } = {}): Promise<Buffer> {
    const st: OverlayState = { ...this.state, ...extra, time: this.time };
    if (this.total > 0 && st.progress === undefined) st.progress = this.time / this.total;
    const t = this.time;
    await this.page.evaluate(
      ([time, s]) =>
        new Promise<void>((resolve) => {
          window.__kv?.set(s);
          window.__kalyosSetTime?.(time);
          // Deux rAF : laisse React valider son état (compteur de face, formulaire) avant la capture.
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
      [t, st] as const,
    );
    return this.page.screenshot({ type: "jpeg", quality: opts.quality ?? 93 });
  }

  /** Encode un JPEG déjà prêt (transitions). */
  async push(buf: Buffer): Promise<void> {
    this.last = buf;
    this.frameNo += 1;
    if (!this.ff.stdin.write(buf)) await new Promise<void>((r) => this.ff.stdin.once("drain", () => r()));
  }

  /** Chemin d'une capture PNG à prendre sur la prochaine image (captures clés, affiches). */
  pendingPng: string | null = null;

  async frame(extra: OverlayState = {}): Promise<void> {
    const jpg = await this.render(extra);
    if (this.pendingPng) {
      const file = this.pendingPng;
      this.pendingPng = null;
      mkdirSync(dirname(file), { recursive: true });
      await sharp(await this.page.screenshot({ type: "png" }))
        .png({ compressionLevel: 9, palette: true, quality: 92, effort: 8 })
        .toFile(file);
    }
    await this.push(jpg);
  }

  /** Joue `seconds` secondes : `fn(p, i)` renvoie l'état du calque de l'image (p de 0 à 1). */
  async play(seconds: number, fn: (p: number, i: number, n: number) => OverlayState | Promise<OverlayState> | void): Promise<void> {
    const n = Math.max(1, Math.round(seconds * FPS));
    for (let i = 0; i < n; i++) {
      const extra = (await fn(n === 1 ? 1 : i / (n - 1), i, n)) ?? {};
      await this.frame(extra);
    }
  }

  /** Immobile (le curseur frémit à peine : l'image vit, aucune image strictement identique). */
  /** Rythme des attentes (1 = durée demandée) : les pauses de lecture sont raccourcies pour tenir dans la durée visée. */
  pace = 0.7;

  async hold(seconds: number, extra: () => OverlayState = () => ({})): Promise<void> {
    const c = this.cursor;
    await this.play(seconds * this.pace, (_p, i) => ({
      ...extra(),
      cursor: this.state.cursor === null ? null : { x: c.x + Math.sin(i / 7) * 1.5, y: c.y + Math.cos(i / 9) * 1.5 },
    }));
  }

  /** Déplace le curseur en douceur (trajet légèrement courbe). */
  async moveTo(x: number, y: number, seconds = 0.9, extra: () => OverlayState = () => ({})): Promise<void> {
    const from = { ...this.cursor };
    const dx = x - from.x;
    const dy = y - from.y;
    const bend = Math.min(60, Math.hypot(dx, dy) * 0.12);
    this.state.cursor = { ...from };
    await this.play(seconds, async (p) => {
      const e = ease(p);
      const cx = from.x + dx * e + (-dy / (Math.hypot(dx, dy) || 1)) * bend * Math.sin(Math.PI * e);
      const cy = from.y + dy * e + (dx / (Math.hypot(dx, dy) || 1)) * bend * Math.sin(Math.PI * e);
      this.cursor = { x: cx, y: cy };
      await this.page.mouse.move(cx, cy);
      return { ...extra(), cursor: { x: cx, y: cy } };
    });
    this.cursor = { x, y };
  }

  /** Défile en douceur jusqu'à `y` (px) ou `seg` (segments de la piste du cube). */
  async scrollTo(target: { y?: number; seg?: number }, seconds = 1.2, from?: { y?: number; seg?: number }, extra: () => OverlayState = () => ({})): Promise<void> {
    const y0 = from?.y ?? (await this.page.evaluate(() => window.scrollY));
    await this.play(seconds, (p) => {
      const e = ease(p);
      const s: OverlayState = { ...extra(), cursor: this.state.cursor === null ? null : { ...this.cursor } };
      if (target.seg !== undefined) s.scrollSeg = lerp(from?.seg ?? 0, target.seg, e);
      else s.scrollY = lerp(y0, target.y ?? 0, e);
      return s;
    });
  }

  /** Amène un élément au tiers supérieur de l'écran, par un défilement doux (si nécessaire). */
  async reveal(loc: Locator, seconds = 1.0): Promise<void> {
    const box = await loc.first().boundingBox();
    if (!box) return;
    const vh = VIEW.height;
    if (box.y > 90 && box.y + box.height < vh - 110) return;
    const y0 = await this.page.evaluate(() => window.scrollY);
    await this.scrollTo({ y: Math.max(0, y0 + box.y - vh * 0.35) }, seconds, { y: y0 });
  }

  async center(loc: Locator): Promise<{ x: number; y: number }> {
    const box = (await loc.first().boundingBox())!;
    return { x: box.x + Math.min(box.width * 0.5, 140), y: box.y + box.height / 2 };
  }

  /** Curseur vers l'élément, anneau vermillon, vrai clic, puis `after` (attente de la nouvelle page) avant la fin de l'anneau. */
  async click(loc: Locator, opts: { move?: number; after?: () => Promise<void>; action?: () => Promise<void> } = {}): Promise<void> {
    await this.reveal(loc);
    const pt = await this.center(loc);
    await this.clickAt(pt.x, pt.y, { ...opts, action: opts.action ?? (() => loc.first().click({ timeout: 10_000 })) });
  }

  /** Comme `click`, sur des coordonnées de la page (ex. panneau de jeu dans le canvas du cube). */
  async clickAt(x: number, y: number, opts: { move?: number; after?: () => Promise<void>; action?: () => Promise<void> } = {}): Promise<void> {
    const pt = { x, y };
    await this.moveTo(pt.x, pt.y, opts.move ?? 0.8);
    const ringN = Math.round(0.5 * FPS);
    const ringAt = (i: number) => ({ cursor: { ...this.cursor }, ring: { x: pt.x, y: pt.y, p: i / (ringN - 1) } });
    const pre = 4;
    for (let i = 0; i < pre; i++) await this.frame(ringAt(i));
    await (opts.action ?? (() => this.page.mouse.click(pt.x, pt.y)))();
    if (opts.after) await opts.after();
    for (let i = pre; i < ringN; i++) await this.frame(ringAt(i));
  }

  /** Saisie lente, un caractère toutes les ~2 images. */
  async type(loc: Locator, text: string, opts: { cps?: number; after?: () => Promise<void> } = {}): Promise<void> {
    await this.click(loc);
    const cps = opts.cps ?? 14;
    let done = 0;
    const n = Math.ceil((text.length / cps) * FPS);
    for (let i = 0; i < n; i++) {
      const upTo = Math.min(text.length, Math.round(((i + 1) / n) * text.length));
      if (upTo > done) {
        await this.page.keyboard.type(text.slice(done, upTo));
        done = upTo;
      }
      await this.frame({ cursor: { ...this.cursor } });
    }
    await opts.after?.();
  }

  /** Charge une page (hors image : aucun temps ne passe) et attend polices, réseau et rendu. */
  async goto(path: string): Promise<void> {
    await this.page.goto(withCapture(path), { waitUntil: "load" });
    await this.settle();
  }

  async settle(): Promise<void> {
    await this.page.waitForLoadState("networkidle").catch(() => undefined);
    await this.page.evaluate(() => document.fonts.ready.then(() => undefined));
    await this.page.waitForTimeout(250);
  }

  /** Capture PNG optimisée (affiches, captures clés). */
  async snapshotPng(file: string, extra: OverlayState = {}): Promise<void> {
    mkdirSync(dirname(file), { recursive: true });
    await this.render(extra); // applique l'état
    const png = await this.page.screenshot({ type: "png" });
    await sharp(png).png({ compressionLevel: 9, palette: true, quality: 92, effort: 8 }).toFile(file);
  }

  async finish(): Promise<Stats> {
    this.ff.stdin.end();
    await this.ffDone;
    return { frames: this.frameNo, seconds: this.frameNo / FPS };
  }
}
