export type RenderMode = "3d" | "lite";

export const MIN_FPS = 30;

type CanvasLike = {
  getContext: (id: string) => unknown;
};

/** Détecte la disponibilité de WebGL (WebGL2 ou WebGL1). */
export function detectWebGL(
  createCanvas: () => CanvasLike = () => document.createElement("canvas"),
): boolean {
  try {
    const canvas = createCanvas();
    return Boolean(
      canvas.getContext("webgl2") ||
        canvas.getContext("webgl") ||
        canvas.getContext("experimental-webgl"),
    );
  } catch {
    return false;
  }
}

/** Détecte la préférence `prefers-reduced-motion: reduce`. */
export function prefersReducedMotion(
  matchMedia: ((query: string) => { matches: boolean }) | undefined =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia.bind(window)
      : undefined,
): boolean {
  if (!matchMedia) return false;
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Mesure le FPS moyen sur `frames` images (>= 1).
 * `now` et `raf` sont injectables pour les tests.
 */
export function measureFps(
  frames = 30,
  now: () => number = () => performance.now(),
  raf: (cb: () => void) => unknown = (cb) => requestAnimationFrame(() => cb()),
): Promise<number> {
  const total = Math.max(1, Math.floor(frames));
  return new Promise((resolve) => {
    let count = 0;
    let start = 0;
    const tick = () => {
      if (count === 0) {
        start = now();
      }
      count += 1;
      if (count > total) {
        const elapsed = now() - start;
        resolve(elapsed > 0 ? (total * 1000) / elapsed : Number.POSITIVE_INFINITY);
        return;
      }
      raf(tick);
    };
    raf(tick);
  });
}

export function chooseRenderMode(input: {
  webgl: boolean;
  reducedMotion: boolean;
  fps: number;
}): RenderMode {
  if (!input.webgl || input.reducedMotion || !(input.fps >= MIN_FPS)) {
    return "lite";
  }
  return "3d";
}
