"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/capabilities";
import { TRANSITION_MS, transitionTarget } from "@/lib/cube/transition";
import "./cube.css";

const SAFETY_MS = 900;

type VTDocument = Document & {
  startViewTransition?: (cb: () => Promise<void> | void) => { finished: Promise<void> };
};

/** Compte les transitions déclenchées (lisible par les tests : `data-cube-transitions` sur <html>). */
function bump() {
  const root = document.documentElement;
  root.dataset.cubeTransitions = String(Number(root.dataset.cubeTransitions ?? "0") + 1);
}

/**
 * Transition de page « cube » : le contenu tourne d'un quart de tour autour d'un axe vertical.
 *  - API View Transitions si disponible (clic sur un lien interne : l'ancienne page et la nouvelle tournent ensemble) ;
 *  - sinon animation CSS 3D (perspective + rotateY) sur `<main>` à chaque changement de page ;
 *  - rien en `prefers-reduced-motion`. Aucune dépendance à WebGL.
 */
export default function PageTransitions() {
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const previous = useRef(pathname);
  const pending = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    pathRef.current = pathname;
    const resolve = pending.current;
    pending.current = null;
    resolve?.();
    if (previous.current === pathname) return;
    previous.current = pathname;
    // Repli sans View Transitions : animation CSS 3D de la nouvelle page.
    if (resolve || prefersReducedMotion() || typeof (document as VTDocument).startViewTransition === "function") return;
    const main = document.getElementById("contenu");
    if (!main) return;
    bump();
    main.classList.add("cube-page-enter");
    window.setTimeout(() => main.classList.remove("cube-page-enter"), TRANSITION_MS + 40);
  }, [pathname]);

  useEffect(() => {
    const doc = document as VTDocument;
    const onClick = (e: MouseEvent) => {
      if (typeof doc.startViewTransition !== "function" || prefersReducedMotion()) return;
      if (document.documentElement.dataset.capture === "1") return; // capture déterministe : pas de transition en temps réel
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const target = transitionTarget(
        {
          href: a.getAttribute("href"),
          target: a.getAttribute("target"),
          download: a.hasAttribute("download"),
          button: e.button,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          defaultPrevented: e.defaultPrevented,
        },
        window.location.origin,
        pathRef.current,
      );
      if (!target || pending.current) return;
      // Le clic n'est pas détourné : le lien (Next Link ou autre) navigue normalement. La transition capture
      // l'ancienne page maintenant et attend le changement de chemin pour capturer la nouvelle.
      const root = document.documentElement;
      root.dataset.cubeTransition = "running";
      bump();
      const vt = doc.startViewTransition!(
        () =>
          new Promise<void>((resolve) => {
            pending.current = resolve;
            // Filet de sécurité : ne jamais figer l'écran si la navigation n'a pas lieu ou tarde.
            window.setTimeout(() => {
              if (pending.current === resolve) pending.current = null;
              resolve();
            }, SAFETY_MS);
          }),
      );
      const done = () => {
        delete root.dataset.cubeTransition;
      };
      vt.finished.then(done, done);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
