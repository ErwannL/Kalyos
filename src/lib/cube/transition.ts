/** Décide si un clic sur un lien doit déclencher la transition de page en cube. */

export type ClickInfo = {
  href: string | null;
  target: string | null;
  download: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
};

/** Durée maximale de la transition (ms). Gardée en phase avec cube.css. */
export const TRANSITION_MS = 560;

const EXCLUDED = /^\/(admin|api|media)(\/|$)/;

/** Renvoie le chemin (+ requête + ancre) cible si la transition s'applique, sinon null. */
export function transitionTarget(info: ClickInfo, origin: string, currentPath: string): string | null {
  if (!info.href || info.defaultPrevented || info.download) return null;
  if (info.button !== 0 || info.metaKey || info.ctrlKey || info.shiftKey || info.altKey) return null;
  if (info.target && info.target !== "_self") return null;
  let url: URL;
  try {
    url = new URL(info.href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const path = url.pathname.replace(/^\/en(?=\/|$)/, "") || "/";
  if (EXCLUDED.test(path) || /^\/admin/.test(currentPath)) return null;
  // Même page (ancre ou rechargement) : pas de transition.
  if (url.pathname === currentPath) return null;
  return url.pathname + url.search + url.hash;
}
