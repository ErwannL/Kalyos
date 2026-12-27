/**
 * Mise en page des projets dans la scène intérieure (logique pure, en pixels d'écran).
 *
 * Le bandeau (titre, compteur, pastilles, barre, légende) est du HTML posé par-dessus la scène 3D : les panneaux doivent
 * tenir dans la place qu'il laisse, quelle que soit la taille de l'écran. Deux formats :
 *  - `portrait` : carte complète (texte de présentation compris), sur tablette et ordinateur ;
 *  - `compact` : statut, nom et genre, dessinés à la taille réelle de l'écran, quand la carte complète serait illisible.
 */
import { PANEL_TEXTURE_H, PANEL_TEXTURE_W } from "./textures";

export type Box = { left: number; top: number; right: number; bottom: number };

/** Place prise par le bandeau, en pixels, dans le repère de la scène. */
export type HudBoxes = {
  /** Bas du haut du bandeau (titre, compteur et en-tête du niveau) : aucun panneau au-dessus. */
  top: number;
  /** Haut de la légende (bouton « Voir les jeux » et consigne) : aucun panneau en dessous. */
  bottom: number;
  /** Éléments posés sur un côté (pastilles, barre de progression, bouton de l'assistant) : on passe à côté, au-dessus ou en dessous. */
  sides: Box[];
};

export type PanelLayout = {
  format: "portrait" | "compact";
  cols: number;
  rows: number;
  /** Taille d'une carte. */
  w: number;
  h: number;
  gapX: number;
  gapY: number;
  /** Centre vertical de la grille (horizontalement, elle est toujours centrée). */
  cy: number;
  /** Échelle des textes du format compact (1 = taille nominale). */
  textScale: number;
};

/** Espace minimal entre un panneau et le bandeau ou le bord de l'écran. */
export const PANEL_MARGIN = 12;
/** Largeur sous laquelle le texte de présentation de la carte complète passe sous 7 px environ. */
export const PORTRAIT_MIN_W = 125;
/** Taille nominale d'une carte compacte : à cette taille, les textes sont à l'échelle 1. */
export const COMPACT_W = 168;
export const COMPACT_H = 96;

const PORTRAIT_RATIO = PANEL_TEXTURE_W / PANEL_TEXTURE_H;
const PORTRAIT_GAP = 0.16;
/** Trois colonnes au plus, quatre au-delà de six projets : une troisième rangée réduirait toutes les cartes. */
const portraitMaxCols = (n: number) => (n > 6 ? 4 : 3);
/** Part de l'écran occupée au plus par la grille de cartes complètes, et son centre vertical. */
const PORTRAIT_FILL_W = 0.8;
const PORTRAIT_FILL_H = 0.62;
const PORTRAIT_CENTER = 0.43;
const COMPACT_GAP = 12;
const COMPACT_MAX_SCALE = 1.25;
/** Une carte compacte ne s'étire pas au-delà : la place en trop reste autour de la grille. */
const COMPACT_MAX_STRETCH = 1.2;

/**
 * Demi-largeur de la pièce à la profondeur des cartes, en hauteurs d'écran : sur un écran très large, les murs latéraux sont
 * visibles et couperaient les cartes posées plus loin (voir CubeScene : pièce de 2,6 unités, cartes à 1,85 de la caméra).
 */
export const ROOM_HALF_W = 0.92;

type Area = { half: number; top: number; bottom: number };

/** Zones libres centrées : toute la hauteur en évitant les côtés, ou moins haut et plus large. */
export function freeAreas(width: number, hud: HudBoxes): Area[] {
  const mid = width / 2;
  const inRange = (y: number) => y > hud.top && y < hud.bottom;
  const tops = [hud.top, ...hud.sides.map((s) => s.bottom).filter(inRange)];
  const bottoms = [hud.bottom, ...hud.sides.map((s) => s.top).filter(inRange)];
  return tops
    .flatMap((top) => bottoms.map((bottom) => ({ top, bottom })))
    .map(({ top, bottom }) => {
      let half = mid - PANEL_MARGIN;
      for (const s of hud.sides) {
        if (s.bottom <= top || s.top >= bottom) continue;
        const clear = s.left >= mid ? s.left - mid : s.right <= mid ? mid - s.right : 0;
        half = Math.min(half, clear - PANEL_MARGIN);
      }
      return { half, top: top + PANEL_MARGIN, bottom: bottom - PANEL_MARGIN };
    })
    .filter((a) => a.half > 0 && a.bottom > a.top);
}

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

function portrait(n: number, width: number, height: number, areas: Area[]): PanelLayout | null {
  let best: PanelLayout | null = null;
  let bestEmpty = 0;
  for (const a of areas) {
    for (let cols = 1; cols <= Math.min(n, portraitMaxCols(n)); cols++) {
      const rows = Math.ceil(n / cols);
      const needW = cols * PORTRAIT_RATIO + (cols - 1) * PORTRAIT_GAP;
      const needH = rows + (rows - 1) * PORTRAIT_GAP;
      const h = Math.min(
        Math.min(a.half * 2, width * PORTRAIT_FILL_W) / needW,
        Math.min(a.bottom - a.top, height * PORTRAIT_FILL_H) / needH,
      );
      const empty = cols * rows - n;
      // À taille égale (à 1 % près), la grille la mieux remplie l'emporte.
      if (best && (h < best.h * 0.99 || (h <= best.h * 1.01 && empty >= bestEmpty))) continue;
      const halfH = (h * needH) / 2;
      const gap = h * PORTRAIT_GAP;
      const cy = clamp(height * PORTRAIT_CENTER, a.top + halfH, a.bottom - halfH);
      best = { format: "portrait", cols, rows, w: h * PORTRAIT_RATIO, h, gapX: gap, gapY: gap, cy, textScale: 1 };
      bestEmpty = empty;
    }
  }
  return best;
}

function compact(n: number, areas: Area[]): PanelLayout | null {
  let best: PanelLayout | null = null;
  let bestFit = 0;
  for (const a of areas) {
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const w = Math.min((a.half * 2 - (cols - 1) * COMPACT_GAP) / cols, COMPACT_W * COMPACT_MAX_SCALE);
      const h = (a.bottom - a.top - (rows - 1) * COMPACT_GAP) / rows;
      if (w <= 0 || h <= 0) continue;
      const textScale = Math.min(w / COMPACT_W, h / COMPACT_H, COMPACT_MAX_SCALE);
      // À taille égale, la grille dont les proportions sont les plus proches de la place libre.
      const cardRatio = COMPACT_W / COMPACT_H;
      const fit = Math.abs(Math.log(((cols / rows) * cardRatio * (a.bottom - a.top)) / (a.half * 2)));
      if (best && (textScale < best.textScale * 0.99 || (textScale <= best.textScale * 1.01 && fit >= bestFit))) continue;
      best = {
        format: "compact",
        cols,
        rows,
        w: Math.round(w),
        h: Math.round(Math.min(h, COMPACT_H * textScale * COMPACT_MAX_STRETCH)),
        gapX: COMPACT_GAP,
        gapY: COMPACT_GAP,
        cy: (a.top + a.bottom) / 2,
        textScale,
      };
      bestFit = fit;
    }
  }
  return best;
}

/** Meilleure grille pour `n` projets : cartes complètes si elles restent lisibles, sinon cartes compactes. */
export function layoutPanels(n: number, width: number, height: number, hud: HudBoxes): PanelLayout | null {
  if (n <= 0) return null;
  const areas = freeAreas(width, hud).map((a) => ({ ...a, half: Math.min(a.half, height * ROOM_HALF_W) }));
  const full = portrait(n, width, height, areas);
  if (full && full.w >= PORTRAIT_MIN_W) return full;
  return compact(n, areas) ?? full;
}

/** Centre de la carte `i`, en pixels depuis le coin haut gauche de l'écran (dernière rangée centrée). */
export function panelCenter(i: number, n: number, width: number, l: PanelLayout): { x: number; y: number } {
  const row = Math.floor(i / l.cols);
  const inRow = Math.min(l.cols, n - row * l.cols);
  return {
    x: width / 2 + ((i % l.cols) - (inRow - 1) / 2) * (l.w + l.gapX),
    y: l.cy + (row - (l.rows - 1) / 2) * (l.h + l.gapY),
  };
}
