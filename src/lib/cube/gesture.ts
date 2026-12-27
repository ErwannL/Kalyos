/**
 * Gestes du Cube Kalyos (molette, trackpad, tactile) : logique pure, sans DOM, testée dans gesture.test.ts.
 *
 * Principe : un geste = une face. Les deltas de molette sont convertis en pixels puis accumulés sur une courte fenêtre ;
 * dès que leur somme dépasse un seuil bas, le cube avance (ou recule) d'un « arrêt » et le geste est verrouillé. Le verrou
 * absorbe la suite de la rafale (inertie du trackpad, plusieurs crans rapprochés) et ne se lève qu'après un court silence,
 * ou plus tôt si le sens s'inverse après le délai minimal.
 *
 * Arrêts : 0 à CUBE_FACES - 1 = faces, CUBE_FACES = scène intérieure (zoom terminé).
 */
import { CUBE_FACES, CUBE_HOLD, clamp01, faceToProgress, insideProgress, totalSegments } from "./scroll";

export type WheelConfig = {
  /** Somme minimale (px) des deltas d'un même sens dans la fenêtre pour changer de face. */
  threshold: number;
  /** Fenêtre d'accumulation (ms). */
  windowMs: number;
  /** Silence (ms) qui termine un geste verrouillé. */
  quietMs: number;
  /** Durée minimale (ms) d'un verrou, même après un silence (le temps que la rotation démarre). */
  cooldownMs: number;
};

export const WHEEL_CONFIG: WheelConfig = { threshold: 8, windowMs: 200, quietMs: 160, cooldownMs: 300 };

/** `WheelEvent.deltaMode` : 0 pixel, 1 ligne, 2 page. */
export const DOM_DELTA_LINE = 1;
export const DOM_DELTA_PAGE = 2;
/** Hauteur d'une ligne en px (Firefox envoie des lignes, souvent 3 par cran). */
export const LINE_PX = 16;

export type WheelSample = { deltaY: number; deltaMode: number; time: number };

export type WheelState = {
  samples: { time: number; delta: number }[];
  locked: boolean;
  lockedAt: number;
  lockDir: -1 | 0 | 1;
  lastTime: number;
};

export const initialWheelState = (): WheelState => ({ samples: [], locked: false, lockedAt: 0, lockDir: 0, lastTime: -Infinity });

/** Delta vertical en pixels, quel que soit `deltaMode`. `pageHeight` : hauteur de la fenêtre pour le mode page. */
export function wheelDeltaPx(deltaY: number, deltaMode: number, pageHeight = 800): number {
  if (!Number.isFinite(deltaY)) return 0;
  if (deltaMode === DOM_DELTA_LINE) return deltaY * LINE_PX;
  if (deltaMode === DOM_DELTA_PAGE) return deltaY * pageHeight;
  return deltaY;
}

const sign = (x: number): -1 | 0 | 1 => (x > 0 ? 1 : x < 0 ? -1 : 0);

/** Vrai si un geste précédent est encore verrouillé à l'instant `time` pour un delta de sens `dir`. */
export function isWheelLocked(s: WheelState, time: number, dir: -1 | 0 | 1, cfg: WheelConfig = WHEEL_CONFIG): boolean {
  if (!s.locked) return false;
  const sinceLock = time - s.lockedAt;
  if (sinceLock < cfg.cooldownMs) return true;
  // Après le délai minimal : un silence ou un changement de sens commence un nouveau geste.
  if (time - s.lastTime >= cfg.quietMs) return false;
  return dir === 0 || dir === s.lockDir;
}

/**
 * Un événement de molette. Renvoie le nouvel état et `step` : +1 (face suivante), -1 (précédente) ou 0 (rien).
 * Pure : l'appelant garde l'état entre deux événements.
 */
export function wheelStep(
  state: WheelState,
  sample: WheelSample,
  cfg: WheelConfig = WHEEL_CONFIG,
  pageHeight = 800,
): { state: WheelState; step: -1 | 0 | 1 } {
  const delta = wheelDeltaPx(sample.deltaY, sample.deltaMode, pageHeight);
  const dir = sign(delta);
  const t = sample.time;
  if (dir === 0) return { state, step: 0 };
  if (isWheelLocked(state, t, dir, cfg)) return { state: { ...state, lastTime: t }, step: 0 };
  // Nouveau geste (ou suite d'un geste non abouti) : on ne garde que les deltas récents et de même sens.
  const samples = [...(state.locked ? [] : state.samples), { time: t, delta }].filter(
    (s) => t - s.time <= cfg.windowMs && sign(s.delta) === dir,
  );
  const sum = samples.reduce((a, s) => a + s.delta, 0);
  if (Math.abs(sum) >= cfg.threshold) {
    return { state: { samples: [], locked: true, lockedAt: t, lockDir: dir, lastTime: t }, step: dir };
  }
  return { state: { samples, locked: false, lockedAt: state.lockedAt, lockDir: 0, lastTime: t }, step: 0 };
}

export type SwipeConfig = {
  /** Distance minimale (px) d'un swipe court et rapide. */
  minDistance: number;
  /** Durée maximale (ms) pour qu'un swipe court compte. */
  maxDurationMs: number;
  /** Au-delà de cette distance (px), le swipe compte quelle que soit sa durée. */
  longDistance: number;
};

export const SWIPE_CONFIG: SwipeConfig = { minDistance: 30, maxDurationMs: 800, longDistance: 70 };

/**
 * Fin d'un swipe tactile : +1 (doigt vers le haut : face suivante), -1 (doigt vers le bas) ou 0.
 * Un swipe = une face au plus. Un geste plus horizontal que vertical est ignoré.
 */
export function swipeStep(
  start: { x: number; y: number; time: number },
  end: { x: number; y: number; time: number },
  cfg: SwipeConfig = SWIPE_CONFIG,
): -1 | 0 | 1 {
  const dy = start.y - end.y;
  const dx = start.x - end.x;
  const dist = Math.abs(dy);
  if (dist < cfg.minDistance || Math.abs(dx) > dist) return 0;
  if (dist < cfg.longDistance && end.time - start.time > cfg.maxDurationMs) return 0;
  return sign(dy);
}

/** Dernier arrêt : la scène intérieure. */
export const LAST_STOP = CUBE_FACES;

/** Arrêt le plus proche d'une progression de piste (0 à 1). */
export function progressToStop(progress: number, faces = CUBE_FACES, hold = CUBE_HOLD): number {
  const seg = clamp01(Number.isFinite(progress) ? progress : 0) * totalSegments(faces, hold);
  return Math.max(0, Math.min(faces, Math.round(seg)));
}

/** Progression de piste d'un arrêt. */
export function stopToProgress(stop: number, faces = CUBE_FACES, hold = CUBE_HOLD): number {
  return stop >= faces ? insideProgress(faces, hold) : faceToProgress(stop, faces, hold);
}

/** Arrêt suivant dans le sens `step`, ou `null` au bord (le défilement natif reprend la main). */
export function nextStop(stop: number, step: -1 | 0 | 1, faces = CUBE_FACES): number | null {
  if (step === 0) return null;
  const n = stop + step;
  return n < 0 || n > faces ? null : n;
}

/** Clé de l'arrêt du cube dans `history.state` : chaque entrée d'historique garde le sien (retour depuis un jeu, rechargement). */
export const CUBE_STOP_KEY = "kalyosCubeStop";

/**
 * Arrêt à rétablir quand la scène 3D remplace la version légère sur une page déjà défilée (retour depuis un jeu, rechargement).
 * Les deux versions n'ont pas la même hauteur : la position rendue par le navigateur tombe n'importe où, souvent en plein zoom.
 * `saved` : arrêt noté dans l'entrée d'historique, prioritaire. `null` : ne pas toucher au défilement (haut de page, ou plus bas
 * que le cube).
 */
export function stopToRestore(saved: unknown, progress: number): number | null {
  if (progress >= 1) return null;
  const known = typeof saved === "number" && Number.isInteger(saved) && saved >= 0 && saved <= LAST_STOP;
  const stop = known ? saved : progressToStop(progress);
  return stop === 0 && progress <= 0 ? null : stop;
}
