"use client";

import { useLayoutEffect } from "react";
import {
  CAPTURE_STORAGE_KEY,
  setCaptureTime,
  setCubeOverride,
  wantsCapture,
  type CubeOverride,
} from "@/lib/capture";

declare global {
  interface Window {
    __kalyosSetTime?: (t: number) => void;
    __kalyosCapture?: { setCube: (o: CubeOverride | null) => void };
  }
}

/**
 * Active le mode capture (voir src/lib/capture.ts). `enabled` vient du serveur (E2E_TEST_ROUTES=1) : quand il est faux,
 * ce composant ne fait rien (aucun attribut, aucune fonction globale), même avec `?capture=1` dans l'URL.
 */
export default function CaptureBridge({ enabled }: { enabled: boolean }) {
  useLayoutEffect(() => {
    if (!enabled) return;
    let stored: string | null = null;
    try {
      stored = sessionStorage.getItem(CAPTURE_STORAGE_KEY);
    } catch {
      /* stockage indisponible : l'URL seule décide */
    }
    if (!wantsCapture(window.location.search, stored)) return;
    try {
      sessionStorage.setItem(CAPTURE_STORAGE_KEY, "1");
    } catch {
      /* idem */
    }
    document.documentElement.dataset.capture = "1";
    window.__kalyosSetTime = setCaptureTime;
    window.__kalyosCapture = { setCube: setCubeOverride };
    return () => {
      delete document.documentElement.dataset.capture;
      delete window.__kalyosSetTime;
      delete window.__kalyosCapture;
      setCubeOverride(null);
    };
  }, [enabled]);
  return null;
}
