/**
 * Petit store de module : TourHost y écrit ce que le menu « Aide » (rendu dans l'en-tête, hors de TourHost) peut proposer.
 * Compatible useSyncExternalStore.
 */
import type { HelpOptions, TourEventDetail, TourKind } from "@/lib/onboarding/types";
import { TOUR_EVENT } from "@/lib/onboarding/types";

export type HelpState = { help: HelpOptions; persist: boolean; area: "public" | "admin" };

const DEFAULT_STATE: HelpState = { help: { resumeUser: null, admin: false, resumeAdmin: null }, persist: false, area: "public" };

let state: HelpState = DEFAULT_STATE;
const listeners = new Set<() => void>();

export const getSnapshot = (): HelpState => state;
export const getServerSnapshot = (): HelpState => DEFAULT_STATE;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit() {
  for (const l of listeners) l();
}

export function setHelpState(next: HelpState): void {
  state = next;
  emit();
}

/** Met à jour seulement les options d'aide (ex. reprise possible après une pause). */
export function updateHelp(patch: Partial<HelpOptions>): void {
  state = { ...state, help: { ...state.help, ...patch } };
  emit();
}

export function resetHelpState(): void {
  state = DEFAULT_STATE;
  emit();
}

/** Demande au moteur de démarrer ou reprendre une visite. Renvoie vrai si le moteur a pris la demande en charge. */
export function requestTour(kind: TourKind, resume: boolean): boolean {
  if (typeof window === "undefined") return false;
  const detail: TourEventDetail = { action: resume ? "resume" : "start", tour: kind };
  const event = new CustomEvent(TOUR_EVENT, { detail, cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
