import { describe, expect, it } from "vitest";
import {
  DOM_DELTA_LINE,
  DOM_DELTA_PAGE,
  LAST_STOP,
  WHEEL_CONFIG,
  initialWheelState,
  nextStop,
  progressToStop,
  stopToProgress,
  stopToRestore,
  swipeStep,
  wheelDeltaPx,
  wheelStep,
  type WheelSample,
} from "./gesture";
import { CUBE_FACES, faceToProgress, insideProgress } from "./scroll";

/** Rejoue une suite d'événements et renvoie la liste des pas déclenchés (hors zéros). */
function replay(samples: WheelSample[]): number[] {
  let state = initialWheelState();
  const steps: number[] = [];
  for (const s of samples) {
    const r = wheelStep(state, s);
    state = r.state;
    if (r.step !== 0) steps.push(r.step);
  }
  return steps;
}

describe("molette et trackpad", () => {
  it("un petit cran (deltaY 4 à 10, mode pixel) avance d'une face après accumulation", () => {
    // Un seul delta de 4 px ne suffit pas, deux ou trois rapprochés (< 200 ms) oui.
    expect(replay([{ deltaY: 4, deltaMode: 0, time: 0 }])).toEqual([]);
    expect(replay([4, 4, 4].map((d, i) => ({ deltaY: d, deltaMode: 0, time: i * 30 })))).toEqual([1]);
    expect(replay([{ deltaY: 10, deltaMode: 0, time: 0 }])).toEqual([1]);
    // Vers le haut : face précédente.
    expect(replay([-5, -5].map((d, i) => ({ deltaY: d, deltaMode: 0, time: i * 40 })))).toEqual([-1]);
  });

  it("les deltas trop espacés ne s'accumulent pas (fenêtre courte)", () => {
    expect(replay([4, 4].map((d, i) => ({ deltaY: d, deltaMode: 0, time: i * (WHEEL_CONFIG.windowMs + 50) })))).toEqual([]);
  });

  it("une rafale de trackpad (inertie) n'avance que d'une face", () => {
    // 1,2 s d'événements toutes les 16 ms, deltas décroissants de 60 à 1 px.
    const burst = Array.from({ length: 75 }, (_, i) => ({ deltaY: Math.max(1, 60 - i), deltaMode: 0, time: i * 16 }));
    expect(replay(burst)).toEqual([1]);
  });

  it("plusieurs crans de molette rapides = un geste ; un nouveau cran après un silence = une face de plus", () => {
    const fast = [0, 40, 80, 120].map((time) => ({ deltaY: 100, deltaMode: 0, time }));
    expect(replay(fast)).toEqual([1]);
    const later = { deltaY: 100, deltaMode: 0, time: 120 + WHEEL_CONFIG.quietMs + WHEEL_CONFIG.cooldownMs };
    expect(replay([...fast, later])).toEqual([1, 1]);
  });

  it("un changement de sens après le délai minimal est un nouveau geste", () => {
    const down = Array.from({ length: 30 }, (_, i) => ({ deltaY: 20, deltaMode: 0, time: i * 16 }));
    const up = { deltaY: -20, deltaMode: 0, time: 30 * 16 };
    expect(replay([...down, up])).toEqual([1, -1]);
  });

  it("deltaMode ligne (Firefox) et page sont convertis en pixels", () => {
    expect(wheelDeltaPx(3, DOM_DELTA_LINE)).toBe(48);
    expect(wheelDeltaPx(1, DOM_DELTA_PAGE, 900)).toBe(900);
    expect(wheelDeltaPx(Number.NaN, 0)).toBe(0);
    // Un seul cran Firefox (1 ligne = 16 px) suffit, alors que 1 px en mode pixel ne suffit pas.
    expect(replay([{ deltaY: 1, deltaMode: DOM_DELTA_LINE, time: 0 }])).toEqual([1]);
    expect(replay([{ deltaY: 1, deltaMode: 0, time: 0 }])).toEqual([]);
    expect(replay([{ deltaY: -3, deltaMode: DOM_DELTA_LINE, time: 0 }])).toEqual([-1]);
  });

  it("un delta nul ne change rien", () => {
    const s = initialWheelState();
    expect(wheelStep(s, { deltaY: 0, deltaMode: 0, time: 0 })).toEqual({ state: s, step: 0 });
  });
});

describe("tactile", () => {
  const at = (x: number, y: number, time: number) => ({ x, y, time });

  it("un swipe court suffit (doigt vers le haut = face suivante)", () => {
    expect(swipeStep(at(100, 400, 0), at(100, 360, 150))).toBe(1);
    expect(swipeStep(at(100, 360, 0), at(100, 400, 150))).toBe(-1);
  });

  it("un tap, un geste horizontal ou un glissé court et lent ne comptent pas", () => {
    expect(swipeStep(at(100, 400, 0), at(102, 395, 100))).toBe(0);
    expect(swipeStep(at(100, 400, 0), at(200, 350, 100))).toBe(0);
    expect(swipeStep(at(100, 400, 0), at(100, 360, 2000))).toBe(0);
    expect(swipeStep(at(100, 400, 0), at(100, 300, 2000))).toBe(1);
  });
});

describe("arrêts du cube", () => {
  it("chaque arrêt correspond à sa progression, dans les deux sens", () => {
    for (let s = 0; s <= LAST_STOP; s++) expect(progressToStop(stopToProgress(s))).toBe(s);
    expect(stopToProgress(CUBE_FACES)).toBe(insideProgress());
    expect(stopToProgress(2)).toBe(faceToProgress(2));
    expect(progressToStop(1)).toBe(LAST_STOP);
    expect(progressToStop(Number.NaN)).toBe(0);
  });

  it("un pas à la fois, null aux bords (le défilement natif reprend)", () => {
    expect(nextStop(0, 1)).toBe(1);
    expect(nextStop(3, -1)).toBe(2);
    expect(nextStop(CUBE_FACES - 1, 1)).toBe(LAST_STOP);
    expect(nextStop(0, -1)).toBeNull();
    expect(nextStop(LAST_STOP, 1)).toBeNull();
    expect(nextStop(2, 0)).toBeNull();
  });
});

describe("arrêt à rétablir quand la 3D apparaît sur une page déjà défilée", () => {
  it("l'arrêt noté dans l'historique l'emporte sur une position tombée en plein zoom (retour depuis un jeu)", () => {
    const midZoom = (stopToProgress(4) + stopToProgress(5)) / 2;
    expect(stopToRestore(LAST_STOP, midZoom)).toBe(LAST_STOP);
    expect(stopToRestore(2, midZoom)).toBe(2);
    expect(stopToRestore(LAST_STOP, 0)).toBe(LAST_STOP);
  });

  it("sans arrêt noté : le plus proche", () => {
    expect(stopToRestore(undefined, stopToProgress(2) + 0.03)).toBe(2);
    expect(stopToRestore("5", stopToProgress(1))).toBe(1);
    expect(stopToRestore(42, stopToProgress(1))).toBe(1);
  });

  it("ne touche à rien en haut de page ni plus bas que le cube", () => {
    expect(stopToRestore(undefined, 0)).toBeNull();
    expect(stopToRestore(0, 0)).toBeNull();
    expect(stopToRestore(5, 1)).toBeNull();
  });
});
