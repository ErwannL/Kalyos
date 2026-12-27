/**
 * Logique pure du Cube Kalyos : correspondance scroll -> face, zoom et état « à l'intérieur ».
 *
 * Le scroll de la piste (`progress` de 0 à 1) est découpé en segments de même longueur :
 *  - `faces - 1` segments de rotation (face k -> face k+1),
 *  - 1 segment de zoom (dernière face -> scène intérieure),
 *  - `hold` segment de pause sur la scène intérieure.
 * Dans un segment de rotation, le quart de départ et le quart d'arrivée sont des paliers (le cube
 * reste sur sa face), la rotation se fait au milieu avec un easing net.
 */

export const CUBE_FACES = 5;
/** Longueur (en segments) de la pause sur la scène intérieure, après le zoom. */
export const CUBE_HOLD = 0.6;
/** Part du segment passée en palier au début de chaque segment (et à la fin d'une rotation). */
export const DWELL = 0.25;

export type CubeState = {
  /** Position continue entre faces, 0 à faces - 1 (déjà adoucie par l'easing). */
  position: number;
  /** Face courante, 0 à faces - 1. */
  face: number;
  /** Zoom dans le cube, 0 à 1. */
  zoom: number;
  /** Vrai quand le zoom est terminé : la scène intérieure est affichée. */
  inside: boolean;
};

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Rampe 0 -> 1 entre `from` et `to`, avec easing. */
function ramp(s: number, from: number, to: number): number {
  return easeInOutCubic((s - from) / (to - from));
}

export function totalSegments(faces = CUBE_FACES, hold = CUBE_HOLD): number {
  return faces + hold;
}

export function scrollToState(progress: number, faces = CUBE_FACES, hold = CUBE_HOLD): CubeState {
  const seg = clamp01(Number.isFinite(progress) ? progress : 0) * totalSegments(faces, hold);
  const last = faces - 1;
  if (seg < last) {
    const k = Math.floor(seg);
    const position = k + ramp(seg - k, DWELL, 1 - DWELL);
    return { position, face: Math.round(position), zoom: 0, inside: false };
  }
  const zoom = seg >= faces ? 1 : ramp(seg - last, DWELL, 1);
  return { position: last, face: last, zoom, inside: zoom >= 0.995 };
}

/** Progression de piste (0 à 1) qui place le cube exactement sur la face `face`. */
export function faceToProgress(face: number, faces = CUBE_FACES, hold = CUBE_HOLD): number {
  const f = Math.max(0, Math.min(faces - 1, Math.round(face)));
  return f / totalSegments(faces, hold);
}

/** Progression de piste de la scène intérieure (zoom terminé). */
export function insideProgress(faces = CUBE_FACES, hold = CUBE_HOLD): number {
  return faces / totalSegments(faces, hold);
}

/**
 * Cible du « snap doux » quand le scroll s'arrête : la face la plus proche ou, arrêté en plein zoom, la dernière face ou la
 * scène intérieure (jamais un cube à moitié ouvert). `null` = ne rien forcer (scène intérieure atteinte).
 */
export function snapProgress(progress: number, faces = CUBE_FACES, hold = CUBE_HOLD): number | null {
  const seg = clamp01(progress) * totalSegments(faces, hold);
  if (seg >= faces - 1e-6) return null;
  return Math.round(seg) / totalSegments(faces, hold);
}

/** Progression de la piste pour un défilement donné (`scrollY` absolu, piste commençant à `trackTop`). */
export function trackProgress(scrollY: number, trackTop: number, trackHeight: number, viewportHeight: number): number {
  const distance = trackHeight - viewportHeight;
  if (!(distance > 0)) return 0;
  return clamp01((scrollY - trackTop) / distance);
}

/** Défilement absolu qui place la piste à `progress`. */
export function progressToScroll(progress: number, trackTop: number, trackHeight: number, viewportHeight: number): number {
  return trackTop + clamp01(progress) * Math.max(0, trackHeight - viewportHeight);
}

/** Étiquette mono « 01 / 05 ». */
export function faceLabel(face: number, faces = CUBE_FACES): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.max(0, Math.min(faces - 1, face)) + 1)} / ${pad(faces)}`;
}
