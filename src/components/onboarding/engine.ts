/**
 * Moteur de la visite guidée : fonctions pures, sans React, testées dans engine.test.ts.
 */
import { isFrOnlyPath, localizePath, splitLang, type Lang } from "@/i18n/config";
import type { Device, TourStep } from "@/lib/onboarding/types";

/** Marge minimale entre la carte et le bord de l'écran, en pixels. */
export const CARD_MARGIN = 12;
/** Écart entre la carte et la zone surlignée (8 px de marge du halo + 8 px d'air). */
export const CARD_GAP = 16;

export type Rect = { top: number; left: number; width: number; height: number };
export type Size = { width: number; height: number };
export type Placement = { mode: "center" | "anchored" | "sheet"; top: number; left: number };

const forDevice = (step: TourStep, device: Device) => !step.devices || step.devices.includes(device);

/** Étapes affichées sur cet appareil. */
export function visibleSteps(steps: TourStep[], device: Device): TourStep[] {
  return steps.filter((s) => forDevice(s, device));
}

/** Indice (dans le tableau complet) de la prochaine étape visible après `from`, ou -1. */
export function nextIndex(steps: TourStep[], from: number, device: Device): number {
  for (let i = from + 1; i < steps.length; i++) if (forDevice(steps[i] as TourStep, device)) return i;
  return -1;
}

/** Indice (dans le tableau complet) de l'étape visible précédant `from`, ou -1. */
export function prevIndex(steps: TourStep[], from: number, device: Device): number {
  for (let i = Math.min(from, steps.length) - 1; i >= 0; i--) if (forDevice(steps[i] as TourStep, device)) return i;
  return -1;
}

/** Mobile : fenêtre étroite (≤ 40rem) ou pointeur tactile principal. */
export function detectDevice(win: Pick<Window, "matchMedia">): Device {
  if (typeof win.matchMedia !== "function") return "desktop";
  return win.matchMedia("(max-width: 40rem)").matches || win.matchMedia("(pointer: coarse)").matches ? "mobile" : "desktop";
}

const trimSlash = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p) || "/";

/** La page courante (avec ou sans préfixe /en) est-elle la route de l'étape (sans préfixe) ? */
export function routeMatches(currentPathname: string, route: string): boolean {
  return trimSlash(splitLang(currentPathname).path) === trimSlash(route);
}

/** Lien interne localisé ; l'admin et les API n'ont jamais de préfixe de langue. */
export function hrefFor(lang: Lang, route: string): string {
  return isFrOnlyPath(route) ? route : localizePath(lang, route);
}

/** Lien externe : URL absolue (http, mailto…) ou protocole relatif. */
export function isExternal(href: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/** Position de la carte : feuille en bas sur mobile ; sous la cible, sinon au-dessus, sinon centrée sur ordinateur. */
export function placeCard(target: Rect | null, card: Size, viewport: Size, device: Device): Placement {
  if (device === "mobile") return { mode: "sheet", top: Math.max(0, viewport.height - card.height), left: 0 };
  const center: Placement = {
    mode: "center",
    top: clamp((viewport.height - card.height) / 2, CARD_MARGIN, viewport.height - card.height - CARD_MARGIN),
    left: clamp((viewport.width - card.width) / 2, CARD_MARGIN, viewport.width - card.width - CARD_MARGIN),
  };
  if (!target) return center;
  const left = clamp(target.left + target.width / 2 - card.width / 2, CARD_MARGIN, viewport.width - card.width - CARD_MARGIN);
  const below = target.top + target.height + CARD_GAP;
  if (below + card.height <= viewport.height - CARD_MARGIN) return { mode: "anchored", top: below, left };
  const above = target.top - CARD_GAP - card.height;
  if (above >= CARD_MARGIN) return { mode: "anchored", top: above, left };
  return center;
}

/**
 * Défilement à appliquer (px, positif vers le bas) pour que la cible laisse la place à la carte : en haut de l'écran
 * (22 % sur ordinateur, la carte se pose dessous ; 12 % sur mobile, au-dessus de la feuille du bas). Une cible plus haute
 * que 40 % de l'écran est centrée. Moins de 4 px d'écart : aucun défilement.
 */
export function scrollDelta(target: Rect, viewportHeight: number, device: Device): number {
  const ratio = device === "mobile" ? 0.12 : 0.22;
  const desired = target.height > viewportHeight * 0.4 ? (viewportHeight - target.height) / 2 : viewportHeight * ratio;
  const delta = Math.round(target.top - Math.max(0, desired));
  return Math.abs(delta) < 4 ? 0 : delta;
}

/** Cible exploitable : présente, mesurable, visible, hors zone masquée. */
export function isUsableTarget(el: Element | null): el is Element {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return false;
  const view = el.ownerDocument.defaultView;
  const style = view?.getComputedStyle(el);
  if (style && (style.display === "none" || style.visibility === "hidden")) return false;
  if (el.closest('[hidden],[aria-hidden="true"]')) return false;
  // Contenu masqué visuellement mais lisible au lecteur d'écran (motif « sr-only », panneau du cube 3D) : un ancêtre
  // réduit à 1 px avec débordement caché, ou découpé par clip-path. Le surligner montrerait un point vide.
  for (let a = el.parentElement; a && a !== el.ownerDocument.body; a = a.parentElement) {
    const cs = view?.getComputedStyle(a);
    if (!cs) break;
    if (cs.clipPath && cs.clipPath !== "none" && /inset\(50%/.test(cs.clipPath)) return false;
    if (/hidden|clip/.test(cs.overflow)) {
      const ar = a.getBoundingClientRect();
      if (ar.width <= 1 || ar.height <= 1) return false;
    }
  }
  return true;
}
