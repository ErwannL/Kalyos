/**
 * Bande-annonce de la fiche d'un jeu, affichée à côté du titre (à la place de la couverture). Fichiers dans `public/videos` :
 * l'admin n'accepte que des images. Remplacer une vidéo = changer le nom du fichier (`-2`, `-3`…), car le navigateur les garde un an.
 *
 * Format attendu (vérifié par game-trailers.test.ts) : MP4 H.264 + AAC, index en tête de fichier (`-movflags +faststart`), 20 Mo au plus.
 */
export interface GameTrailer {
  video: string;
  poster: string;
  width: number;
  height: number;
  /** Durée en secondes, arrondie. */
  seconds: number;
  /** Éclairs rapides dans la vidéo : un avertissement s'affiche avant la lecture. */
  flashes: boolean;
}

export const GAME_TRAILERS: Readonly<Record<string, GameTrailer>> = {
  "tuer-hier": {
    video: "/videos/tuer-hier-1.mp4",
    poster: "/videos/tuer-hier-1.jpg",
    width: 1920,
    height: 1080,
    seconds: 38,
    flashes: true,
  },
  ghostline: {
    video: "/videos/ghostline-1.mp4",
    poster: "/videos/ghostline-1.jpg",
    width: 1920,
    height: 1080,
    seconds: 33,
    flashes: false,
  },
};
