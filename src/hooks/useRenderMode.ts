"use client";

import { useEffect, useState } from "react";
import {
  chooseRenderMode,
  detectWebGL,
  measureFps,
  prefersReducedMotion,
  type RenderMode,
} from "@/lib/capabilities";

export type RenderState = {
  mode: RenderMode;
  ready: boolean;
  /** Vrai si `?render=3d` force le mode 3D (la mesure de FPS est alors ignorée, WebGL et reduced-motion restent respectés). */
  forced: boolean;
};

/** Surcharge explicite du mode via `?render=3d|lite` (tests, démonstrations). */
function renderOverride(): "3d" | "lite" | null {
  try {
    const v = new URLSearchParams(window.location.search).get("render");
    return v === "3d" || v === "lite" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Renvoie `{ mode: 'lite', ready: false }` par défaut (SSR / avant détection),
 * puis le mode détecté avec `ready: true`.
 * La mesure de FPS n'est lancée que si WebGL est disponible et que
 * l'utilisateur n'a pas demandé de mouvement réduit.
 */
export function useRenderState(): RenderState {
  const [state, setState] = useState<RenderState>({ mode: "lite", ready: false, forced: false });

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const webgl = detectWebGL();
      const reducedMotion = prefersReducedMotion();
      const override = renderOverride();
      const forced = override === "3d" && webgl && !reducedMotion;
      const fps = forced ? Number.POSITIVE_INFINITY : webgl && !reducedMotion && override !== "lite" ? await measureFps() : 0;
      if (!cancelled) {
        setState({ mode: chooseRenderMode({ webgl, reducedMotion, fps }), ready: true, forced });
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
