import Link from "next/link";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import GameGrid from "@/components/GameGrid";
import CubeHome from "@/components/CubeHome";
import SubscribeForm from "@/components/SubscribeForm";
import Reveal from "@/components/Reveal";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { externalGameUrl } from "@/lib/content/game-links";
import { firstParagraph, getGames, getPage } from "@/lib/content/public";
import { getPublicRepoLinks } from "@/lib/github-audit/public";


export default async function Home() {
  const { lang, t } = await getT();
  const [games, studio] = await Promise.all([getGames(), getPage("studio")]);
  const studioText = studio ? firstParagraph(studio.body) : "";
  const githubUrls = await getPublicRepoLinks(games);
  return (
    <CubeHome
      lang={lang}
      studioText={studioText}
      games={games.map((g) => ({
        slug: g.slug,
        name: g.name,
        genre: g.genre,
        pitch: g.pitch,
        status: g.status,
        accentColor: g.accentColor,
        href: externalGameUrl(g.externalUrl),
        githubUrl: githubUrls[g.slug],
      }))}
      sections={{
        studio: (
          <section className="section numbered" aria-labelledby="studio-titre">
            <Reveal>
              <h2 id="studio-titre">{t.home.studioTitle}</h2>
              {studio ? (
                <>
                  <FrenchOnlyNotice lang={lang} />
                  <p className="prose" lang="fr">
                    {studioText}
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
        ),
        games: (
          <section className="section numbered" aria-labelledby="jeux-titre">
            <Reveal>
              <h2 id="jeux-titre">{t.home.gamesTitle}</h2>
            </Reveal>
            <GameGrid games={games} lang={lang} githubUrls={githubUrls} />
          </section>
        ),
        press: (
          <section className="section numbered" aria-labelledby="presse-accueil">
            <Reveal>
              <h2 id="presse-accueil">{t.home.pressTitle}</h2>
              <p className="prose">{t.home.pressIntro}</p>
              <p>
                <Link className="btn" href={localizePath(lang, "/presse")}>
                  {t.home.pressMore}
                </Link>
              </p>
            </Reveal>
          </section>
        ),
        newsletter: (
          <section className="section numbered" aria-labelledby="newsletter-titre">
            <Reveal>
              <h2 id="newsletter-titre">{t.home.newsletterTitle}</h2>
              <p className="prose">{t.home.newsletterIntro}</p>
              <SubscribeForm lang={lang} />
            </Reveal>
          </section>
        ),
      }}
    />
  );
}
