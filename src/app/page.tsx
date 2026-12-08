import Link from "next/link";
import GameGrid from "@/components/GameGrid";
import HomeHero from "@/components/HomeHero";
import Reveal from "@/components/Reveal";
import { firstParagraph, getGames, getPage } from "@/lib/content/public";

export const revalidate = 60; // ISR (secondes) ; doit être un littéral

export default async function Home() {
  const [games, studio] = await Promise.all([getGames(), getPage("studio")]);
  return (
    <>
      <HomeHero />
      <section className="section" aria-labelledby="studio-titre">
        <Reveal>
          <h2 id="studio-titre">Le studio</h2>
          {studio ? <p className="prose">{firstParagraph(studio.body)}</p> : null}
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
        <GameGrid games={games} />
      </section>
    </>
  );
}
