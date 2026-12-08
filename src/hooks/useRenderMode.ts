"use client";

import { useEffect, useState } from "react";
import {
  chooseRenderMode,
  detectWebGL,
  measureFps,
  prefersReducedMotion,
  type RenderMode,
} from "@/lib/capabilities";

export type RenderState = { mode: RenderMode; ready: boolean };

/**
 * Renvoie `{ mode: 'lite', ready: false }` par défaut (SSR / avant détection),
 * puis le mode détecté avec `ready: true`.
 * La mesure de FPS n'est lancée que si WebGL est disponible et que
 * l'utilisateur n'a pas demandé de mouvement réduit.
 */
export function useRenderState(): RenderState {
  const [state, setState] = useState<RenderState>({ mode: "lite", ready: false });

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const webgl = detectWebGL();
      const reducedMotion = prefersReducedMotion();
      const fps = webgl && !reducedMotion ? await measureFps() : 0;
      if (!cancelled) {
        setState({ mode: chooseRenderMode({ webgl, reducedMotion, fps }), ready: true });
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

/** Renvoie 'lite' par défaut, puis le mode détecté. */
export function useRenderMode(): RenderMode {
  return useRenderState().mode;
}
