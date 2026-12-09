/** Dessin 2D des faces du cube et des panneaux de la scène intérieure (CanvasTexture). Navigateur uniquement. */
import type { CubePalette } from "./theme";
import { wrapLines } from "./text";

export type FaceKind = "logo" | "studio" | "games" | "press" | "newsletter";

export type FaceSpec = {
  kind: FaceKind;
  /** « 02 / 05 » */
  label: string;
  /** Nom court de la face (étiquette mono). */
  name: string;
  title: string;
  body: string;
  /** Lignes de liste (jeux). */
  items: string[];
  cta: string;
};

export type PanelSpec = {
  name: string;
  genre: string;
  pitch: string;
  status: string;
  accent: string;
  index: string;
};

export const FACE_TEXTURE_SIZE = 1024;
export const PANEL_TEXTURE_W = 512;
export const PANEL_TEXTURE_H = 672;

const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
const SANS = '"Helvetica Neue", Helvetica, Arial, system-ui, sans-serif';

function ctx2d(canvas: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D {
  const c = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!c) throw new Error("canvas 2d indisponible");
  return c;
}

function cornerCut(c: CanvasRenderingContext2D, w: number, size: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(w - size, 0);
  c.lineTo(w, 0);
  c.lineTo(w, size);
  c.closePath();
  c.fill();
}

function spaced(c: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let cx = x;
  for (const ch of text) {
    c.fillText(ch, cx, y);
    cx += c.measureText(ch).width + spacing;
  }
}

export function drawFace(canvas: HTMLCanvasElement, spec: FaceSpec, p: CubePalette): void {
  const S = FACE_TEXTURE_SIZE;
  canvas.width = S;
  canvas.height = S;
  const c = ctx2d(canvas);
  const pad = 72;
  c.fillStyle = p.ink;
  c.fillRect(0, 0, S, S);
  // Cadre fin et angle coupé : angles vifs.
  c.strokeStyle = p.inkAlt;
  c.lineWidth = 2;
  for (let i = 1; i < 8; i++) {
    c.beginPath();
    c.moveTo(0, (S / 8) * i);
    c.lineTo(S, (S / 8) * i);
    c.moveTo((S / 8) * i, 0);
    c.lineTo((S / 8) * i, S);
    c.stroke();
  }
  c.strokeStyle = p.accent;
  c.lineWidth = 6;
  c.strokeRect(24, 24, S - 48, S - 48);
  cornerCut(c, S - 24, 150, p.accent);

  c.textBaseline = "alphabetic";
  c.fillStyle = p.accent;
  c.font = `700 40px ${MONO}`;
  c.fillText(spec.label, pad, pad + 40);
  c.fillStyle = p.muted;
  c.font = `500 34px ${MONO}`;
  c.textAlign = "left";
  c.fillText(spec.name.toUpperCase(), pad, pad + 92);

  if (spec.kind === "logo") {
    c.fillStyle = p.bone;
    c.font = `800 190px ${SANS}`;
    spaced(c, spec.title.toUpperCase(), pad - 6, 520, 4);
    c.fillStyle = p.phosphor;
    c.fillRect(pad, 560, 120, 12);
    c.fillStyle = p.bone;
    c.font = `500 46px ${SANS}`;
    const lines = wrapLines((s) => c.measureText(s).width, spec.body, S - pad * 2, 4);
    lines.forEach((l, i) => c.fillText(l, pad, 650 + i * 64));
  } else {
    c.fillStyle = p.bone;
    c.font = `800 92px ${SANS}`;
    const titleLines = wrapLines((s) => c.measureText(s).width, spec.title.toUpperCase(), S - pad * 2 - 90, 3);
    titleLines.forEach((l, i) => c.fillText(l, pad, 300 + i * 100));
    const top = 300 + (titleLines.length - 1) * 100 + 50;
    c.fillStyle = p.accent;
    c.fillRect(pad, top - 10, 96, 10);
    const bottom = S - pad - 90; // au-dessus de l'appel à l'action
    if (spec.items.length > 0) {
      c.font = `700 46px ${MONO}`;
      spec.items.slice(0, 6).forEach((it, i) => {
        const y = top + 70 + i * 64;
        if (y > bottom) return;
        c.fillStyle = i % 2 === 0 ? p.bone : p.muted;
        const line = wrapLines((s) => c.measureText(s).width, it, S - pad * 2 - 50, 1)[0] ?? "";
        c.fillText(`${String(i + 1).padStart(2, "0")}  ${line}`, pad, y);
      });
    } else {
      c.fillStyle = p.bone;
      c.font = `500 48px ${SANS}`;
      const maxLines = Math.max(1, Math.floor((bottom - (top + 70)) / 64) + 1);
      const lines = wrapLines((s) => c.measureText(s).width, spec.body, S - pad * 2, maxLines);
      lines.forEach((l, i) => c.fillText(l, pad, top + 70 + i * 64));
    }
  }

  // Appel à l'action en pied de face.
  c.fillStyle = p.phosphor;
  c.fillRect(pad, S - pad - 54, 22, 22);
  c.fillStyle = p.bone;
  c.font = `700 40px ${MONO}`;
  c.fillText(spec.cta, pad + 44, S - pad - 32);
}

/** Face décorative (dessous du cube). */
export function drawBlankFace(canvas: HTMLCanvasElement, p: CubePalette): void {
  const S = 256;
  canvas.width = S;
  canvas.height = S;
  const c = ctx2d(canvas);
  c.fillStyle = p.ink;
  c.fillRect(0, 0, S, S);
  c.strokeStyle = p.accent;
  c.lineWidth = 4;
  c.strokeRect(12, 12, S - 24, S - 24);
}

/** Grille des murs de la pièce intérieure. */
export function drawGrid(canvas: HTMLCanvasElement, p: CubePalette): void {
  const S = 512;
  canvas.width = S;
  canvas.height = S;
  const c = ctx2d(canvas);
  c.fillStyle = p.ink;
  c.fillRect(0, 0, S, S);
  c.strokeStyle = p.inkAlt;
  c.lineWidth = 2;
  const n = 8;
  for (let i = 0; i <= n; i++) {
    c.beginPath();
    c.moveTo((S / n) * i, 0);
    c.lineTo((S / n) * i, S);
    c.moveTo(0, (S / n) * i);
    c.lineTo(S, (S / n) * i);
    c.stroke();
  }
  c.fillStyle = p.accent;
  for (let i = 0; i < n; i += 2) c.fillRect((S / n) * i - 3, (S / n) * ((i * 3) % n) - 3, 6, 6);
}

export function drawPanel(canvas: HTMLCanvasElement, spec: PanelSpec, p: CubePalette): void {
  const W = PANEL_TEXTURE_W;
  const H = PANEL_TEXTURE_H;
  canvas.width = W;
  canvas.height = H;
  const c = ctx2d(canvas);
  const pad = 36;
  c.fillStyle = p.inkAlt;
  c.fillRect(0, 0, W, H);
  c.fillStyle = spec.accent;
  c.fillRect(0, 0, W, 18);
  cornerCut(c, W, 90, p.ink);
  c.strokeStyle = spec.accent;
  c.lineWidth = 4;
  c.strokeRect(2, 2, W - 4, H - 4);
  c.textBaseline = "alphabetic";
  c.fillStyle = p.phosphor;
  c.font = `700 26px ${MONO}`;
  c.fillText(spec.index, pad, 82);
  c.fillStyle = p.muted;
  c.font = `500 26px ${MONO}`;
  c.fillText(spec.status.toUpperCase(), pad, 122);
  c.fillStyle = p.bone;
  c.font = `800 62px ${SANS}`;
  const name = wrapLines((s) => c.measureText(s).width, spec.name.toUpperCase(), W - pad * 2, 3);
  name.forEach((l, i) => c.fillText(l, pad, 230 + i * 68));
  const y0 = 230 + name.length * 68 + 16;
  c.fillStyle = spec.accent;
  c.font = `700 28px ${MONO}`;
  c.fillText(spec.genre, pad, y0);
  c.fillStyle = p.bone;
  c.font = `500 30px ${SANS}`;
  const lines = wrapLines((s) => c.measureText(s).width, spec.pitch, W - pad * 2, 5);
  lines.forEach((l, i) => c.fillText(l, pad, y0 + 56 + i * 40));
  c.fillStyle = p.phosphor;
  c.font = `700 44px ${MONO}`;
  c.fillText("→", W - pad - 44, H - pad);
}
