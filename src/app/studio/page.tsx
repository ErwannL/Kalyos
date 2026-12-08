import type { Metadata } from "next";
import Link from "next/link";
import Reveal from "@/components/Reveal";
import { STUDIO_TEXTE } from "@/content/games";

export const metadata: Metadata = {
  title: "Studio",
  description: "Kalyos est un studio indépendant formé par Erwann, Ti Pierre et Akan.",
};

export default function StudioPage() {
  return (
    <article className="section">
      <h1>Le studio</h1>
      <Reveal>
        <p className="prose">{STUDIO_TEXTE}</p>
      </Reveal>
      <Reveal>
        <h2>L&apos;équipe</h2>
        <ul className="prose">
          <li>Erwann</li>
          <li>Ti Pierre</li>
          <li>Akan</li>
        </ul>
      </Reveal>
      <p>
        <Link className="btn" href="/jeux">
          Voir nos jeux
        </Link>
      </p>
    </article>
  );
}
