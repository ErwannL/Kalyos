/**
 * Liens vers les jeux. La fiche d'un jeu (`/jeux/<slug>`) mène à son site (`games.external_url`), seule adresse connue pour y
 * jouer ; `/<slug>` y va directement. Logique pure, testée dans game-links.test.ts.
 */
import type { PlayMode } from "@/content/game-facts";
import type { GameStatus } from "@/db/schema";

/** URL du site du projet si elle est utilisable comme lien (http ou https, hôte présent), sinon `null`. */
export function externalGameUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

/**
 * Adresse courte d'un jeu, `/<slug>` (`/ascendrya`) : son site, ou `null` si la page n'existe pas. Un jeu hébergé sur cette même
 * adresse répond avant Kalyos (deploy/games/jeux/jeux.caddy) : s'il arrive ici, il n'est pas installé, et y renvoyer tournerait en rond.
 */
export function gameShortcut(slug: string, externalUrl: string | null | undefined, siteUrl: string): string | null {
  const target = externalGameUrl(externalUrl);
  if (!target) return null;
  const u = new URL(target);
  return u.origin === new URL(siteUrl).origin && u.pathname.replace(/\/+$/, "") === `/${slug}` ? null : target;
}

/**
 * Ce que propose le bouton principal d'une fiche. `play` vient de `GAME_FACTS` (absent : jeu non décrit) ; un jeu décrit sans
 * mode n'est pas encore jouable, son adresse n'est que celle de son site.
 */
export function playAction(play: readonly PlayMode[] | undefined, status: GameStatus): "play" | "download" | "site" {
  if (!play) return status === "sorti" ? "play" : "site";
  if (play.includes("navigateur")) return "play";
  return play.includes("telechargement") ? "download" : "site";
}
