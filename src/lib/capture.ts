/**
 * Mode « capture » : rendu déterministe image par image, pour fabriquer les vidéos de démonstration (demo/video/).
 *
 * Ce mode n'existe QUE si le serveur est lancé avec E2E_TEST_ROUTES=1 (variable jamais définie en production, comme pour
 * /api/test/mails) ET que l'URL porte `?capture=1` (le choix est mémorisé dans sessionStorage pour la suite de l'onglet).
 * Il fige les animations et transitions CSS (html[data-capture="1"], voir globals.css), arrête la boucle d'images du cube
 * et expose :
 *  - `window.__kalyosSetTime(t)` : avance l'horloge de capture à `t` secondes et dessine UNE image (cube compris) ;
 *  - `window.__kalyosCapture.setCube({ pos, zoom, mx, my } | null)` : pose le cube directement (sinon il suit le scroll).
 */

export const CAPTURE_PARAM = "capture";
export const CAPTURE_STORAGE_KEY = "kalyos-capture";

/** Seul E2E_TEST_ROUTES=1 active le mode ; sinon rien n'est exposé au navigateur. */
export function captureEnabled(env: Record<string, string | undefined>): boolean {
  return env.E2E_TEST_ROUTES === "1";
}

/** `?capture=1` dans l'URL, ou choix déjà mémorisé pour l'onglet. */
export function wantsCapture(search: string, stored: string | null): boolean {
  return new URLSearchParams(search).get(CAPTURE_PARAM) === "1" || stored === "1";
}

export type CubeOverride = { pos?: number; zoom?: number; mx?: number; my?: number };

type FrameListener = (t: number) => void;
const listeners = new Set<FrameListener>();
let cubeOverride: CubeOverride | null = null;
let captureTime = 0;

/** Abonne un dessin d'image au temps de capture ; renvoie la fonction de désabonnement. */
export function registerCaptureFrame(fn: FrameListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setCaptureTime(t: number): void {
  captureTime = t;
  listeners.forEach((fn) => fn(t));
}

export const getCaptureTime = (): number => captureTime;
export const getCubeOverride = (): CubeOverride | null => cubeOverride;
export function setCubeOverride(o: CubeOverride | null): void {
  cubeOverride = o;
}

/** Vrai si le pont de capture est actif sur cette page. */
export function isCaptureActive(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.capture === "1";
}
