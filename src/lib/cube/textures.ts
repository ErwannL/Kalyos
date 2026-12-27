/** Dessin 2D des faces du cube et des panneaux de la scène intérieure (CanvasTexture). Navigateur uniquement. */
import type { CubeFonts, CubePalette } from "./theme";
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

export type FolderPanelSpec = {
  name: string;
  /** Mot de l'onglet (« Dossier »). */
  tab: string;
  /** « 2 jeux » */
  count: string;
  index: string;
  /** Contenu du dossier ; `color` à `null` pour un sous-dossier. */
  items: { name: string; color: string | null }[];
};

export const FACE_TEXTURE_SIZE = 1024;
export const PANEL_TEXTURE_W = 512;
export const PANEL_TEXTURE_H = 672;


function ctx2d(canvas: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D {
  const c = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!c) throw new Error("canvas 2d indisponible");
  return c;
}

/**
 * Pose la police `font(px)` en réduisant sa taille jusqu'à ce que `text` tienne dans `maxWidth` (jamais sous `min`), et renvoie
 * la taille retenue. Un texte encore trop long à `min` est à couper en lignes par l'appelant.
 */
function fitFont(c: CanvasRenderingContext2D, font: (px: number) => string, text: string, px: number, min: number, maxWidth: number): number {
  c.font = font(px);
  const w = c.measureText(text).width;
  if (w > maxWidth) {
    px = Math.max(min, Math.floor((px * maxWidth) / w));
    c.font = font(px);
  }
  return px;
}

/** Mot le plus long (à l'affichage) : il ne peut pas être coupé, sa largeur borne la taille de la police. */
function widestWord(c: CanvasRenderingContext2D, text: string): string {
  return text.split(/\s+/).reduce((a, b) => (c.measureText(b).width > c.measureText(a).width ? b : a), "");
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

export function drawFace(canvas: HTMLCanvasElement, spec: FaceSpec, p: CubePalette, f: CubeFonts): void {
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
  c.font = `700 40px ${f.mono}`;
  c.fillText(spec.label, pad, pad + 40);
  c.fillStyle = p.muted;
  c.font = `400 34px ${f.mono}`;
  c.textAlign = "left";
  c.fillText(spec.name.toUpperCase(), pad, pad + 92);

  if (spec.kind === "logo") {
    c.fillStyle = p.bone;
    c.font = `italic 900 230px ${f.display}`;
    c.fillText(spec.title, pad - 6, 520);
    c.fillStyle = p.phosphor;
    c.fillRect(pad, 560, 120, 12);
    c.fillStyle = p.bone;
    c.font = `400 46px ${f.text}`;
    const lines = wrapLines((s) => c.measureText(s).width, spec.body, S - pad * 2, 4);
    lines.forEach((l, i) => c.fillText(l, pad, 650 + i * 64));
  } else {
    c.fillStyle = p.bone;
    c.font = `italic 900 104px ${f.display}`;
    const titleLines = wrapLines((s) => c.measureText(s).width, spec.title, S - pad * 2 - 90, 3);
    titleLines.forEach((l, i) => c.fillText(l, pad, 300 + i * 100));
    const top = 300 + (titleLines.length - 1) * 100 + 50;
    c.fillStyle = p.accent;
    c.fillRect(pad, top - 10, 96, 10);
    const bottom = S - pad - 90; // au-dessus de l'appel à l'action
    if (spec.items.length > 0) {
      c.font = `700 44px ${f.mono}`;
      // Autant de noms que la face en contient ; au-delà, la dernière ligne dit combien il en reste.
      const room = Math.floor((bottom - (top + 70)) / 64) + 1;
      const shown = spec.items.length > room ? room - 1 : spec.items.length;
      spec.items.slice(0, shown).forEach((it, i) => {
        c.fillStyle = i % 2 === 0 ? p.bone : p.muted;
        const line = wrapLines((s) => c.measureText(s).width, it, S - pad * 2 - 50, 1)[0] ?? "";
        c.fillText(`${String(i + 1).padStart(2, "0")}  ${line}`, pad, top + 70 + i * 64);
      });
      if (shown < spec.items.length) {
        c.fillStyle = p.phosphor;
        c.fillText(`+${spec.items.length - shown}`, pad, top + 70 + shown * 64);
      }
    } else {
      c.fillStyle = p.bone;
      c.font = `400 48px ${f.text}`;
      const maxLines = Math.max(1, Math.floor((bottom - (top + 70)) / 64) + 1);
      const lines = wrapLines((s) => c.measureText(s).width, spec.body, S - pad * 2, maxLines);
      lines.forEach((l, i) => c.fillText(l, pad, top + 70 + i * 64));
    }
  }

  // Appel à l'action en pied de face.
  c.fillStyle = p.phosphor;
  c.fillRect(pad, S - pad - 54, 22, 22);
  c.fillStyle = p.bone;
  fitFont(c, (px) => `700 ${px}px ${f.mono}`, spec.cta, 40, 28, S - pad * 2 - 44);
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

export function drawPanel(canvas: HTMLCanvasElement, spec: PanelSpec, p: CubePalette, f: CubeFonts): void {
  const W = PANEL_TEXTURE_W;
  const H = PANEL_TEXTURE_H;
  canvas.width = W;
  canvas.height = H;
  const c = ctx2d(canvas);
  const pad = 36;
  c.fillStyle = p.inkAlt;
  c.fillRect(0, 0, W, H);
  // Palette du studio : la couleur propre au jeu n'apparaît que dans un filet fin sous le bandeau.
  c.fillStyle = p.accent;
  c.fillRect(0, 0, W, 18);
  c.fillStyle = spec.accent;
  c.fillRect(0, 18, W, 4);
  cornerCut(c, W, 90, p.ink);
  c.strokeStyle = p.accent;
  c.lineWidth = 4;
  c.strokeRect(2, 2, W - 4, H - 4);
  c.textBaseline = "alphabetic";
  c.fillStyle = p.phosphor;
  c.font = `700 26px ${f.mono}`;
  c.fillText(spec.index, pad, 82);
  c.fillStyle = p.muted;
  c.font = `400 26px ${f.mono}`;
  c.fillText(spec.status.toUpperCase(), pad, 122);
  c.fillStyle = p.bone;
  const measure = (t: string) => c.measureText(t).width;
  const nameFont = (px: number) => `italic 900 ${px}px ${f.display}`;
  c.font = nameFont(76);
  fitFont(c, nameFont, widestWord(c, spec.name), 76, 40, W - pad * 2);
  const name = wrapLines(measure, spec.name, W - pad * 2, 3);
  name.forEach((l, i) => c.fillText(l, pad, 230 + i * 74));
  const y0 = 230 + name.length * 74 + 20;
  // Un genre un peu long rétrécit pour rester sur une ligne ; au-delà, il passe à la ligne sans sortir de la carte.
  c.fillStyle = p.accent;
  fitFont(c, (px) => `700 ${px}px ${f.mono}`, spec.genre, 28, 24, W - pad * 2);
  const genre = wrapLines(measure, spec.genre, W - pad * 2, 2);
  genre.forEach((l, i) => c.fillText(l, pad, y0 + i * 34));
  c.fillStyle = p.bone;
  c.font = `400 30px ${f.text}`;
  const y1 = y0 + (genre.length - 1) * 34 + 56;
  // Le texte s'arrête au-dessus de la flèche.
  const lines = wrapLines(measure, spec.pitch, W - pad * 2, Math.min(5, Math.floor((H - pad - 22 - y1) / 40) + 1));
  lines.forEach((l, i) => c.fillText(l, pad, y1 + i * 40));
  c.fillStyle = p.phosphor;
  c.font = `700 44px ${f.mono}`;
  c.fillText("→", W - pad - 44, H - pad);
}

/**
 * Carte compacte (téléphone) : statut, nom et genre, sans le texte de présentation, qui serait illisible à cette taille.
 * Dessinée en pixels d'écran (`w` × `h`, multipliés par `dpr`) : la taille des caractères est donc celle affichée.
 */
export function drawCompactPanel(
  canvas: HTMLCanvasElement,
  spec: PanelSpec,
  p: CubePalette,
  f: CubeFonts,
  { w, h, textScale: k, dpr }: { w: number; h: number; textScale: number; dpr: number },
): void {
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const c = ctx2d(canvas);
  c.scale(canvas.width / w, canvas.height / h);
  const pad = 12 * k;
  const max = w - pad * 2;
  const measure = (t: string) => c.measureText(t).width;
  c.fillStyle = p.inkAlt;
  c.fillRect(0, 0, w, h);
  c.fillStyle = p.accent;
  c.fillRect(0, 0, w, 5 * k);
  c.fillStyle = spec.accent;
  c.fillRect(0, 5 * k, w, 1.5);
  cornerCut(c, w, 22 * k, p.ink);
  c.strokeStyle = p.accent;
  c.lineWidth = 1.5;
  c.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);
  c.textBaseline = "alphabetic";
  c.font = `700 ${10 * k}px ${f.mono}`;
  c.fillStyle = p.phosphor;
  c.fillText(spec.index, pad, 23 * k);
  const indexW = measure(`${spec.index} `);
  c.fillStyle = p.muted;
  c.font = `400 ${10 * k}px ${f.mono}`;
  c.fillText(spec.status.toUpperCase(), pad + indexW, 23 * k);
  c.fillStyle = p.bone;
  fitFont(c, (px) => `italic 900 ${px}px ${f.display}`, spec.name, 24 * k, 13 * k, max);
  c.fillText(wrapLines(measure, spec.name, max, 1)[0] ?? "", pad, 50 * k);
  // Genre sur deux lignes au plus ; la seconde laisse la place de la flèche.
  c.fillStyle = p.accent;
  c.font = `700 ${11 * k}px ${f.mono}`;
  const arrowW = 20 * k;
  let genre = wrapLines(measure, spec.genre, max, 2);
  if (measure(genre[1] ?? "") > max - arrowW) genre = wrapLines(measure, spec.genre, max - arrowW, 2);
  genre.forEach((l, i) => c.fillText(l, pad, (69 + i * 14) * k));
  c.fillStyle = p.phosphor;
  c.font = `700 ${16 * k}px ${f.mono}`;
  c.textAlign = "right";
  c.fillText("→", w - pad, h - 10 * k);
}

/** Onglet et feuille de derrière d'un dossier ; renvoie le haut de la carte de devant. Le reste du canvas reste transparent. */
function folderShell(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  k: number,
  tab: string,
  p: CubePalette,
  f: CubeFonts,
): { top: number; width: number } {
  const off = 10 * k;
  const tabH = 20 * k;
  const top = tabH - 2 * k;
  c.clearRect(0, 0, w, h);
  c.fillStyle = p.ink;
  c.fillRect(off, top / 2 + 4 * k, w - off, h - top / 2 - 12 * k);
  c.strokeStyle = p.muted;
  c.lineWidth = 1.5 * k;
  c.strokeRect(off, top / 2 + 4 * k, w - off - k, h - top / 2 - 12 * k);
  c.font = `700 ${10 * k}px ${f.mono}`;
  c.textBaseline = "alphabetic";
  const label = tab.toUpperCase();
  const tabW = c.measureText(label).width + 30 * k;
  c.fillStyle = p.bone;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(tabW - 12 * k, 0);
  c.lineTo(tabW, tabH);
  c.lineTo(0, tabH);
  c.closePath();
  c.fill();
  c.fillStyle = p.ink;
  c.fillText(label, 10 * k, 14 * k);
  const width = w - off;
  c.fillStyle = p.inkAlt;
  c.fillRect(0, top, width, h - top);
  c.strokeStyle = p.bone;
  c.lineWidth = 2 * k;
  c.strokeRect(k, top + k, width - 2 * k, h - top - 2 * k);
  return { top, width };
}

/** Carré de couleur d'un jeu ; contour pour un sous-dossier. */
function swatch(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string | null, p: CubePalette) {
  if (color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  } else {
    c.strokeStyle = p.bone;
    c.lineWidth = 2;
    c.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }
}

export function drawFolderPanel(canvas: HTMLCanvasElement, spec: FolderPanelSpec, p: CubePalette, f: CubeFonts): void {
  const W = PANEL_TEXTURE_W;
  const H = PANEL_TEXTURE_H;
  canvas.width = W;
  canvas.height = H;
  const c = ctx2d(canvas);
  const { top, width } = folderShell(c, W, H, 2.4, spec.tab, p, f);
  const pad = 36;
  const max = width - pad * 2;
  const measure = (t: string) => c.measureText(t).width;
  c.fillStyle = p.phosphor;
  c.font = `700 28px ${f.mono}`;
  c.fillText(spec.index, pad, top + 58);
  const indexW = measure(`${spec.index}  `);
  c.fillStyle = p.muted;
  c.font = `400 28px ${f.mono}`;
  c.fillText(spec.count.toUpperCase(), pad + indexW, top + 58);
  c.fillStyle = p.bone;
  const nameFont = (px: number) => `italic 900 ${px}px ${f.display}`;
  c.font = nameFont(72);
  fitFont(c, nameFont, widestWord(c, spec.name), 72, 40, max);
  const name = wrapLines(measure, spec.name, max, 3);
  name.forEach((l, i) => c.fillText(l, pad, top + 158 + i * 70));
  // Liste du contenu calée en bas, au-dessus de la flèche.
  const rows = spec.items.slice(0, 6);
  const y0 = H - 92 - (rows.length - 1) * 38;
  c.font = `400 28px ${f.mono}`;
  rows.forEach((it, i) => {
    const y = y0 + i * 38;
    swatch(c, pad, y - 20, 26, 20, it.color, p);
    c.fillStyle = p.bone;
    c.fillText(wrapLines(measure, it.name, max - 44, 1)[0] ?? "", pad + 44, y);
  });
  c.fillStyle = p.phosphor;
  c.font = `700 44px ${f.mono}`;
  c.fillText("→", width - pad - 30, H - 34);
}

/** Carte compacte d'un dossier : ses jeux en six cases, les noms seraient illisibles à cette taille. */
export function drawCompactFolderPanel(
  canvas: HTMLCanvasElement,
  spec: FolderPanelSpec,
  p: CubePalette,
  f: CubeFonts,
  { w, h, textScale: k, dpr }: { w: number; h: number; textScale: number; dpr: number },
): void {
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const c = ctx2d(canvas);
  c.scale(canvas.width / w, canvas.height / h);
  const { top, width } = folderShell(c, w, h, k, spec.tab, p, f);
  const pad = 10 * k;
  const max = width - pad * 2;
  const measure = (t: string) => c.measureText(t).width;
  c.font = `700 ${10 * k}px ${f.mono}`;
  c.fillStyle = p.phosphor;
  c.fillText(spec.index, pad, top + 13 * k);
  const indexW = measure(`${spec.index} `);
  c.fillStyle = p.muted;
  c.font = `400 ${10 * k}px ${f.mono}`;
  c.fillText(spec.count.toUpperCase(), pad + indexW, top + 13 * k);
  c.fillStyle = p.bone;
  const nameFont = (px: number) => `italic 900 ${px}px ${f.display}`;
  // Un nom long passe sur deux lignes : il reste la place au-dessus des cases.
  fitFont(c, nameFont, spec.name, 20 * k, 14 * k, max);
  wrapLines(measure, spec.name, max, 2).forEach((l, i) => c.fillText(l, pad, top + (32 + i * 14) * k));
  const cellW = 20 * k;
  const cellH = 9 * k;
  for (let i = 0; i < 6; i++) {
    const x = pad + (i % 3) * (cellW + 4 * k);
    const y = h - 6 * k - (2 - Math.floor(i / 3)) * cellH - (1 - Math.floor(i / 3)) * 3 * k;
    const it = spec.items[i];
    if (it) swatch(c, x, y, cellW, cellH, it.color, p);
    else {
      c.strokeStyle = p.muted;
      c.lineWidth = 1;
      c.setLineDash([3, 2]);
      c.strokeRect(x, y, cellW, cellH);
      c.setLineDash([]);
    }
  }
  c.fillStyle = p.phosphor;
  c.font = `700 ${16 * k}px ${f.mono}`;
  c.textAlign = "right";
  c.fillText("→", width - pad, h - 10 * k);
}
