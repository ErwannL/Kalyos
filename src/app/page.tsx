import Link from "next/link";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import GameGrid from "@/components/GameGrid";
import HomeHero from "@/components/HomeHero";
import SubscribeForm from "@/components/SubscribeForm";
import Reveal from "@/components/Reveal";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { firstParagraph, getGames, getPage } from "@/lib/content/public";

export const revalidate = 60; // ISR (secondes) ; doit être un littéral

export default async function Home() {
  const { lang, t } = await getT();
  const [games, studio] = await Promise.all([getGames(), getPage("studio")]);
  return (
    <>
      <HomeHero lang={lang} />
      <section className="section numbered" aria-labelledby="studio-titre">
        <Reveal>
          <h2 id="studio-titre">{t.home.studioTitle}</h2>
          {studio ? (
            <>
              <FrenchOnlyNotice lang={lang} />
              <p className="prose" lang="fr">
                {firstParagraph(studio.body)}
              </p>
            </>
          ) : null}
          <p>
            <Link className="btn" href={localizePath(lang, "/studio")}>
              {t.home.studioMore}
            </Link>
          </p>
        </Reveal>
      </section>
      <section className="section numbered" aria-labelledby="jeux-titre">
        <Reveal>
          <h2 id="jeux-titre">{t.home.gamesTitle}</h2>
        </Reveal>
        <GameGrid games={games} lang={lang} />
      </section>
      <section className="section numbered" aria-labelledby="newsletter-titre">
        <Reveal>
          <h2 id="newsletter-titre">{t.home.newsletterTitle}</h2>
          <p className="prose">{t.home.newsletterIntro}</p>
          <SubscribeForm lang={lang} />
        </Reveal>
      </section>
    </>
  );
}
