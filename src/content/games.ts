/**
 * Catalogue des jeux du studio.
 *
 * ATTENTION : seul Ascendrya est un jeu réel. Les entrées « Projet 2 » à « Projet 6 »
 * (`placeholder: true`) sont provisoires : contenu à remplacer par l'admin (carte 199).
 */

export type GameStatus = "en-cours" | "en-projet";

export type Game = {
  slug: string;
  nom: string;
  pitch: string;
  statut: GameStatus;
  genre: string;
  /** Couleur d'accent (hexadécimal), utilisée en décor sur fond sombre. */
  couleur: string;
  /** Jeu provisoire dont le contenu reste à définir. */
  placeholder?: boolean;
  /** Lien externe (préinscription, etc.). */
  lien?: string;
};

export const STUDIO_TEXTE =
  "Kalyos est un studio indépendant de jeux vidéo formé par Erwann, Ti Pierre et Akan. " +
  "Nous construisons des jeux et l'écosystème qui les entoure : un site, une plateforme " +
  "pour les joueurs et des outils maison.";

export const STATUT_LABELS: Record<GameStatus, string> = {
  "en-cours": "En cours",
  "en-projet": "En projet",
};

export const GAMES: Game[] = [
  {
    slug: "ascendrya",
    nom: "Ascendrya",
    pitch: "Un idle game où chaque ascension ouvre de nouveaux horizons. Préinscriptions ouvertes.",
    statut: "en-cours",
    genre: "Idle game",
    couleur: "#8ab4ff",
    lien: "https://ascendrya.com",
  },
  {
    slug: "projet-2",
    nom: "Projet 2",
    pitch: "Bientôt dévoilé.",
    statut: "en-cours",
    genre: "À définir",
    couleur: "#ff9ec4",
    placeholder: true,
  },
  {
    slug: "projet-3",
    nom: "Projet 3",
    pitch: "Bientôt dévoilé.",
    statut: "en-cours",
    genre: "À définir",
    couleur: "#7ee0b5",
    placeholder: true,
  },
  {
    slug: "projet-4",
    nom: "Projet 4",
    pitch: "Bientôt dévoilé.",
    statut: "en-cours",
    genre: "À définir",
    couleur: "#ffd479",
    placeholder: true,
  },
  {
    slug: "projet-5",
    nom: "Projet 5",
    pitch: "Bientôt dévoilé.",
    statut: "en-projet",
    genre: "À définir",
    couleur: "#c2a3ff",
    placeholder: true,
  },
  {
    slug: "projet-6",
    nom: "Projet 6",
    pitch: "Bientôt dévoilé.",
    statut: "en-projet",
    genre: "À définir",
    couleur: "#7fd8ff",
    placeholder: true,
  },
];

export function getGame(slug: string): Game | undefined {
  return GAMES.find((g) => g.slug === slug);
}
