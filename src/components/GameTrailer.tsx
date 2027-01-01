"use client";

import { useRef, useState } from "react";
import type { GameTrailer as Trailer } from "@/content/game-trailers";

export interface TrailerTexts {
  label: string;
  watch: string;
  caption: string;
}

/**
 * Bande-annonce d'un jeu. Jamais lancée seule (son, éclairs, forfait mobile) : rien n'est téléchargé avant l'appui, sauf l'image fixe.
 * Le bouton s'efface dès la lecture ; les commandes du navigateur restent là, et suffisent sans JavaScript.
 */
export default function GameTrailer({ trailer, texts }: { trailer: Trailer; texts: TrailerTexts }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const watch = () => {
    // Refus du navigateur : le bouton reste, et les commandes de la vidéo aussi.
    video.current?.play().catch(() => undefined);
    video.current?.focus();
  };
  return (
    <figure className="fiche-trailer">
      <video
        ref={video}
        controls
        playsInline
        preload="none"
        poster={trailer.poster}
        width={trailer.width}
        height={trailer.height}
        aria-label={texts.label}
        onPlay={() => setStarted(true)}
      >
        <source src={trailer.video} type="video/mp4" />
        <a href={trailer.video}>{texts.label}</a>
      </video>
      {/* Bouton sous l'image : il ne cache pas l'affiche, et l'avertissement se lit avant lui. */}
      <figcaption>
        <p>{texts.caption}</p>
        {started ? null : (
          <button type="button" className="btn fiche-trailer-play" onClick={watch}>
            {texts.watch}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
