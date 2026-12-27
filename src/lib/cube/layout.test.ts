import { describe, expect, it } from "vitest";
import { PANEL_MARGIN, PORTRAIT_MIN_W, ROOM_HALF_W, freeAreas, layoutPanels, panelCenter, type Box, type HudBoxes, type PanelLayout } from "./layout";

/** Bandeaux relevés dans le navigateur (pixels) : en-tête du niveau en haut, bouton « Voir les jeux » en bas. */
const SCREENS: Record<string, { w: number; h: number; hud: HudBoxes }> = {
  "téléphone 320 × 568": {
    w: 320,
    h: 568,
    hud: { top: 136, bottom: 506, sides: [{ left: 84, top: 35, right: 304, bottom: 89 }, { left: 84, top: 79, right: 304, bottom: 81 }] },
  },
  "téléphone 390 × 664": {
    w: 390,
    h: 664,
    hud: { top: 136, bottom: 602, sides: [{ left: 154, top: 38, right: 374, bottom: 91 }, { left: 154, top: 82, right: 374, bottom: 84 }] },
  },
  "téléphone couché 740 × 360": {
    w: 740,
    h: 360,
    hud: { top: 52, bottom: 300, sides: [{ left: 666, top: 47, right: 710, bottom: 263 }] },
  },
  "téléphone couché, sans lien GitHub, bouton de l'assistant plus haut que la légende": {
    w: 740,
    h: 360,
    hud: { top: 40, bottom: 330, sides: [{ left: 666, top: 43, right: 710, bottom: 259 }, { left: 589, top: 296, right: 724, bottom: 344 }] },
  },
  "fenêtre d'ordinateur large et basse 1366 × 560": {
    w: 1366,
    h: 560,
    hud: { top: 48, bottom: 422, sides: [{ left: 1098, top: 58, right: 1318, bottom: 102 }, { left: 1094, top: 125, right: 1318, bottom: 127 }] },
  },
  "ordinateur 1280 × 760": {
    w: 1280,
    h: 760,
    hud: { top: 120, bottom: 690, sides: [{ left: 1012, top: 63, right: 1232, bottom: 117 }, { left: 1008, top: 127, right: 1232, bottom: 129 }] },
  },
};

const cards = (n: number, w: number, l: PanelLayout): Box[] =>
  Array.from({ length: n }, (_, i) => {
    const { x, y } = panelCenter(i, n, w, l);
    return { left: x - l.w / 2, top: y - l.h / 2, right: x + l.w / 2, bottom: y + l.h / 2 };
  });
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("projets de la scène intérieure", () => {
  for (const [name, { w, h, hud }] of Object.entries(SCREENS)) {
    it(`${name} : 1 à 7 cartes, jamais sur le bandeau, l'une sur l'autre ou hors de l'écran`, () => {
      for (let n = 1; n <= 7; n++) {
        const l = layoutPanels(n, w, h, hud)!;
        const boxes = cards(n, w, l);
        boxes.forEach((b, i) => {
          expect(b.left).toBeGreaterThanOrEqual(0);
          expect(b.right).toBeLessThanOrEqual(w);
          expect(w / 2 - b.left).toBeLessThanOrEqual(h * ROOM_HALF_W + 1); // pas dans le mur de la pièce
          expect(b.top).toBeGreaterThanOrEqual(hud.top);
          expect(b.bottom).toBeLessThanOrEqual(hud.bottom);
          for (const s of hud.sides) expect(overlap(b, s)).toBe(false);
          for (const o of boxes.slice(i + 1)) expect(overlap(b, o)).toBe(false);
        });
      }
    });
  }

  it("téléphone : cartes compactes sur 2 colonnes, aux textes à une taille lisible", () => {
    const { w, h, hud } = SCREENS["téléphone 390 × 664"]!;
    const l = layoutPanels(6, w, h, hud)!;
    expect(l).toMatchObject({ format: "compact", cols: 2, rows: 3 });
    expect(l.textScale).toBeGreaterThanOrEqual(1);
  });

  it("téléphone couché : 3 colonnes à côté des pastilles", () => {
    const { w, h, hud } = SCREENS["téléphone couché 740 × 360"]!;
    expect(layoutPanels(6, w, h, hud)).toMatchObject({ format: "compact", cols: 3, rows: 2 });
  });

  it("ordinateur : cartes complètes, 3 colonnes, 62 % de la hauteur", () => {
    const { w, h, hud } = SCREENS["ordinateur 1280 × 760"]!;
    const l = layoutPanels(6, w, h, hud)!;
    expect(l).toMatchObject({ format: "portrait", cols: 3, rows: 2 });
    expect(l.w).toBeGreaterThan(PORTRAIT_MIN_W);
    expect(l.h * 2 + l.gapY).toBeCloseTo(760 * 0.62, 5);
  });

  it("ordinateur, sept projets : cartes complètes sur 4 + 3, à la même taille que six", () => {
    const { w, h, hud } = SCREENS["ordinateur 1280 × 760"]!;
    const l = layoutPanels(7, w, h, hud)!;
    expect(l).toMatchObject({ format: "portrait", cols: 4, rows: 2 });
    expect(l.h).toBeCloseTo(layoutPanels(6, w, h, hud)!.h, 0);
  });

  it("fenêtre d'ordinateur très basse : cartes compactes sur 3 colonnes, pas une seule rangée", () => {
    const l = layoutPanels(6, 1366, 540, { top: 48, bottom: 402, sides: [{ left: 1098, top: 58, right: 1318, bottom: 127 }] })!;
    expect(l).toMatchObject({ format: "compact", cols: 3, rows: 2 });
  });

  it("quatre projets : une grille pleine plutôt que 3 + 1", () => {
    const { w, h, hud } = SCREENS["ordinateur 1280 × 760"]!;
    expect(layoutPanels(4, w, h, hud)).toMatchObject({ cols: 2, rows: 2 });
  });

  it("bandeau masqué (vidéos) : tout l'écran est libre ; aucun projet : rien à placer", () => {
    expect(freeAreas(1000, { top: 0, bottom: 600, sides: [] })).toEqual([
      { half: 500 - PANEL_MARGIN, top: PANEL_MARGIN, bottom: 600 - PANEL_MARGIN },
    ]);
    expect(layoutPanels(0, 1000, 600, { top: 0, bottom: 600, sides: [] })).toBeNull();
  });
});
