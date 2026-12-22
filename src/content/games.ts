/**
 * Catalogue des jeux du studio.
 *
 * Source du seed uniquement (`npm run db:seed`) : la vitrine lit la base. Projets réels : Ascendrya (projet 1), Lumiraw (projet 2,
 * dépôt ErwannL/Manga) et Ghostline (projet 3, code dans jeux/ghostline). Les entrées « Projet 4 » à « Projet 6 »
 * (`placeholder: true`) sont provisoires : contenu à remplacer depuis l'admin.
 */

export type GameStatus = "en-cours" | "en-projet" | "sorti";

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
  "Kalyos est un studio indépendant de jeux vidéo formé par Erwann, Pierre et Akan. " +
  "Nous construisons des jeux et l'écosystème qui les entoure : un site, une plateforme " +
  "pour les joueurs et des outils maison.";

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
    slug: "lumiraw",
    nom: "Lumiraw",
    pitch: "L'outil maison qui aide à traduire les mangas : bulles repérées, texte traduit et relettré, ton fidèle.",
    statut: "en-cours",
    genre: "Outil de traduction de mangas",
    couleur: "#ff9ec4",
    lien: "https://games.unicorn-geological.ts.net:8443",
  },
  {
    // En production, la carte a été posée par deploy/games/ghostline/kalyos-card.mjs (le seed n'y est pas relancé) : mêmes textes.
    slug: "ghostline",
    nom: "Ghostline",
    pitch: "Course en 3D contre des IA qui apprennent à piloter sous vos yeux. Seul ou jusqu'à quatre en écran partagé.",
    statut: "sorti",
    genre: "Jeu de course",
    couleur: "#ff6a3d",
    lien: "https://games.unicorn-geological.ts.net:10000",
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
