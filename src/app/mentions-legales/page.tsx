import type { Metadata } from "next";

export const metadata: Metadata = { title: "Mentions légales" };

export default function MentionsLegales() {
  return (
    <article className="section">
      <h1>Mentions légales</h1>
      <p className="prose">Texte provisoire, à compléter.</p>
      <p className="prose">
        Éditeur : studio Kalyos (Erwann, Ti Pierre et Akan). Hébergeur, directeur de la
        publication et coordonnées : à compléter.
      </p>
    </article>
  );
}
