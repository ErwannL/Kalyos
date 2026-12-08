import Link from "next/link";
import GameGrid from "@/components/GameGrid";
import HomeHero from "@/components/HomeHero";
import Reveal from "@/components/Reveal";
import { STUDIO_TEXTE } from "@/content/games";

export default function Home() {
  return (
    <>
      <HomeHero />
      <section className="section" aria-labelledby="studio-titre">
        <Reveal>
          <h2 id="studio-titre">Le studio</h2>
          <p className="prose">{STUDIO_TEXTE}</p>
          <p>
            <Link className="btn" href="/studio">
              En savoir plus sur le studio
            </Link>
          </p>
        </Reveal>
      </section>
      <section className="section" aria-labelledby="jeux-titre">
        <Reveal>
          <h2 id="jeux-titre">Nos jeux</h2>
        </Reveal>
        <GameGrid />
      </section>
    </>
  );
}
