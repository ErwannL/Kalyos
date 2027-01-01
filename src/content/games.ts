/**
 * Catalogue des jeux du studio.
 *
 * Source du seed uniquement (`npm run db:seed`) : la vitrine lit la base. Projets réels : Ascendrya (projet 1), Lumiraw (projet 2,
 * dépôt ErwannL/Manga), Ghostline (projet 3, code dans jeux/ghostline), Deep Sweep (projet 4, dépôt ErwannL/deep-sweep),
 * Octorail (projet 5, à télécharger pour Windows), Tuer Hier (projet 6), NORDLYS (projet 7, le jeu d'Akan) et Ricochet (projet 8,
 * le jeu de tir de Pierre). `placeholder` annonce un projet avant son contenu : c'est le cas de Ricochet tant qu'il n'est pas en ligne.
 * En production, le seed n'est pas relancé : les cartes Ghostline, Deep Sweep, Octorail et Tuer Hier y sont posées par
 * deploy/games/kalyos-card.mjs, avec les mêmes textes (vérifié par kalyos-card.test.ts).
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
  /** Dossier de l'accueil où le seed range le jeu (voir `GAME_FOLDERS`). */
  dossier?: (typeof GAME_FOLDERS)[number]["slug"];
};

/** L'accueil montre 6 éléments au plus : au-delà, les jeux se rangent en dossiers. */
export const GAME_FOLDERS = [
  { slug: "outils", nom: "Outils" },
  { slug: "jeux-de-voitures", nom: "Jeux de voitures" },
  { slug: "jeux-de-tir", nom: "Jeux de tir" },
] as const;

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
    lien: "https://kalyos.unicorn-geological.ts.net/lumiraw/",
    dossier: "outils",
  },
  {
    slug: "ghostline",
    nom: "Ghostline",
    pitch: "Course en 3D contre des IA qui apprennent à piloter sous vos yeux. Seul ou jusqu'à quatre en écran partagé.",
    statut: "sorti",
    genre: "Jeu de course",
    couleur: "#ff6a3d",
    lien: "https://kalyos.unicorn-geological.ts.net/ghostline/",
    dossier: "jeux-de-voitures",
  },
  {
    slug: "deep-sweep",
    nom: "Deep Sweep",
    pitch: "Nettoyez le fond de l'océan à l'aspirateur, du lagon à la fosse abyssale. Seul ou jusqu'à quatre sur le même écran.",
    statut: "sorti",
    genre: "Jeu de nettoyage en coop",
    couleur: "#3fd0c9",
    lien: "https://kalyos.unicorn-geological.ts.net/deep-sweep/",
  },
  {
    slug: "octorail",
    nom: "Octorail",
    pitch: "Huit voies, huit mondes, un seul réseau à rallumer. Prenez les commandes de votre train, seul ou jusqu'à huit. Gratuit, pour Windows.",
    statut: "sorti",
    genre: "Aventure ferroviaire",
    couleur: "#e2b45a",
    lien: "https://kalyos.unicorn-geological.ts.net/octorail/",
  },
  {
    slug: "tuer-hier",
    nom: "Tuer Hier",
    pitch: "Tuez la cible. Remontez le temps. Battez celui que vous étiez hier. Seul ou jusqu'à huit, sur ordinateur ou téléphone.",
    statut: "en-cours",
    genre: "Action 3D contre la montre",
    couleur: "#ff4b1f",
    lien: "https://kalyos.unicorn-geological.ts.net/tuer-hier/",
    dossier: "jeux-de-tir",
  },
  {
    slug: "nordlys",
    nom: "NORDLYS",
    pitch: "Seul la nuit sur une route enneigée sans fin, ou jusqu'à quatre dans une forêt immense. Balade ou course. Gratuit, pour Windows et Mac.",
    statut: "en-cours",
    genre: "Rallye de nuit, solo et multijoueur",
    couleur: "#ff5a1c",
    // Sa page de téléchargement est servie par Kalyos, sans barre finale.
    lien: "https://kalyos.unicorn-geological.ts.net/nordlys",
    dossier: "jeux-de-voitures",
  },
  {
    // Annonce : ni lien, ni infos pratiques avant sa mise en ligne. À compléter avec `lien`, game-facts.ts et game-updates/sources.ts.
    slug: "ricochet",
    nom: "Ricochet",
    pitch: "Le jeu de tir de Pierre arrive bientôt.",
    statut: "en-cours",
    genre: "Jeu de tir",
    couleur: "#9be15d",
    placeholder: true,
    dossier: "jeux-de-tir",
  },
];
