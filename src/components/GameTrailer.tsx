"use client";

import { useRef, useState } from "react";
import type { GameTrailer as Trailer } from "@/content/game-trailers";

export interface TrailerTexts {
  label: string;
  watch: string;
  length: string;
  failed: string;
  /** Avertissement d'éclairs, s'il y en a. */
  warning?: string;
}

/**
 * Bande-annonce d'un jeu. Jamais lancée seule (son, éclairs, forfait mobile) : rien n'est téléchargé avant l'appui, sauf l'image fixe.
 * Le bouton s'efface dès que l'image bouge ; les commandes du navigateur restent là, et suffisent sans JavaScript.
 */
export default function GameTrailer({ trailer, texts }: { trailer: Trailer; texts: TrailerTexts }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const watch = () => {
    const el = video.current;
    if (!el) return;
    if (failed) el.load(); // Après un échec, le navigateur ne redemande pas le fichier de lui-même.
    setFailed(false);
    // Un échec de chargement est signalé par onError ; un refus du navigateur laisse le bouton en place.
    el.play().catch(() => undefined);
    el.focus();
  };
  return (
    <figure className="fiche-trailer">
      {/* Avant la vidéo : il se lit avant de toucher aux commandes du navigateur, qui la lancent aussi. */}
      {texts.warning ? <p className="fiche-trailer-warning">{texts.warning}</p> : null}
      <video
        ref={video}
        controls
        playsInline
        preload="none"
        poster={trailer.poster}
        width={trailer.width}
        height={trailer.height}
        aria-label={texts.label}
        onPlaying={() => {
          setStarted(true);
          setFailed(false);
        }}
      >
        <source src={trailer.video} type="video/mp4" onError={() => setFailed(true)} />
        <a href={trailer.video}>{texts.label}</a>
      </video>
      {/* Bouton sous l'image : il ne cache pas l'affiche. */}
      <figcaption>
        <p role="status">{failed ? texts.failed : texts.length}</p>
        {started ? null : (
          <button type="button" className="btn fiche-trailer-play" onClick={watch}>
            {texts.watch}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
