import type { KeyboardEvent } from "react";

const SCROLL_KEYS = new Set(["PageDown", "PageUp", "Home", "End"]);

/** Éléments où ces touches ont un sens propre (déplacer le curseur, changer une valeur) : on n'y touche pas. */
const OWN_KEYS = "textarea, input, select, [contenteditable=''], [contenteditable='true']";

/**
 * PageDown, PageUp, Début et Fin avec le focus sur un bouton ou un lien du panneau : le navigateur ferait défiler la page
 * derrière (les boutons ne sont pas dans la zone des messages). On fait défiler la zone des messages à la place.
 * Renvoie vrai si la touche a été prise en charge. Sans animation : rien à adapter pour `prefers-reduced-motion`.
 */
export function scrollLogOnKey(e: KeyboardEvent<HTMLElement>, log: HTMLElement | null): boolean {
  if (!log || e.defaultPrevented || !SCROLL_KEYS.has(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  const target = e.target instanceof Element ? e.target : null;
  // La zone des messages, focalisée, défile déjà d'elle-même.
  if (!target || target === log || target.closest(OWN_KEYS)) return false;
  e.preventDefault();
  switch (e.key) {
    case "PageDown":
      log.scrollTop += log.clientHeight * 0.9;
      break;
    case "PageUp":
      log.scrollTop -= log.clientHeight * 0.9;
      break;
    case "Home":
      log.scrollTop = 0;
      break;
    default:
      log.scrollTop = log.scrollHeight;
  }
  return true;
}
