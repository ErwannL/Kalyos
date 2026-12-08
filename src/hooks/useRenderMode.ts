"use client";

import { useEffect, useState } from "react";
import {
  chooseRenderMode,
  detectWebGL,
  measureFps,
  prefersReducedMotion,
  type RenderMode,
} from "@/lib/capabilities";

/**
 * Renvoie 'lite' par défaut (SSR / avant détection), puis le mode détecté.
 * La mesure de FPS n'est lancée que si WebGL est disponible et que
 * l'utilisateur n'a pas demandé de mouvement réduit.
 */
export function useRenderMode(): RenderMode {
  const [mode, setMode] = useState<RenderMode>("lite");

  useEffect(() => {
    let cancelled = false;
    const webgl = detectWebGL();
    const reducedMotion = prefersReducedMotion();

    // Sans WebGL ou avec mouvement réduit, le mode reste 'lite' (valeur initiale).
    if (!webgl || reducedMotion) return;

    measureFps().then((fps) => {
      if (!cancelled) setMode(chooseRenderMode({ webgl, reducedMotion, fps }));
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return mode;
}
