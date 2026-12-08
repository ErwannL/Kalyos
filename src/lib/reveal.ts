/** Logique d'animation au scroll (fade / slide), sans dépendance à React. */

export const HIDDEN_CLASS = "reveal-hidden";
export const VISIBLE_CLASS = "reveal-in";

type Target = {
  classList: { add: (c: string) => void; remove: (c: string) => void };
  getBoundingClientRect: () => { top: number };
};

type ObserverLike = { observe: (t: Target) => void; disconnect: () => void };
type ObserverFactory = (
  cb: (entries: { isIntersecting: boolean; target: Target }[]) => void,
) => ObserverLike;

/**
 * Prépare l'animation d'un élément. Le contenu reste visible par défaut (sans JS) :
 * on ne masque que les éléments situés sous la ligne de flottaison, juste avant
 * de les observer. Renvoie une fonction de nettoyage.
 */
export function setupReveal(
  el: Target,
  opts: {
    reducedMotion: boolean;
    viewportHeight: number;
    createObserver?: ObserverFactory;
  },
): () => void {
  if (opts.reducedMotion || !opts.createObserver) return () => {};
  if (el.getBoundingClientRect().top < opts.viewportHeight) {
    el.classList.add(VISIBLE_CLASS);
    return () => {};
  }
  el.classList.add(HIDDEN_CLASS);
  const observer = opts.createObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.remove(HIDDEN_CLASS);
        entry.target.classList.add(VISIBLE_CLASS);
        observer.disconnect();
      }
    }
  });
  observer.observe(el);
  return () => observer.disconnect();
}
