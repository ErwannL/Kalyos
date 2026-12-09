import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SubscribeForm from "@/components/SubscribeForm";
import Markdown from "@/components/Markdown";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import { localizePath } from "@/i18n/config";
import { dateFormatter } from "@/i18n";
import { getT } from "@/i18n/server";
import { updateBanner } from "@/lib/github/banner";
import { getStorage } from "@/lib/media/storage";
import { getGame, getGameLeaderboards, getGameReleases, getGameSlugs } from "@/lib/content/public";

type Params = { slug: string };

// Pages générées à la demande si la base est vide ou inaccessible au build, puis mises en cache (ISR).
export const revalidate = 60; // ISR (secondes) ; doit être un littéral
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Params[]> {
  return (await getGameSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const { t } = await getT();
  const game = await getGame(slug);
  if (!game) return { title: t.meta.gameNotFoundTitle };
  return { title: game.name, description: game.placeholder ? t.meta.gameSoonDescription : game.pitch };
}

export default async function GamePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const { lang, t } = await getT();
  const g = t.games;
  const l = (p: string) => localizePath(lang, p);
  const game = await getGame(slug);
  if (!game) notFound();
  const releases = await getGameReleases(game.id);
  const leaderboards = await getGameLeaderboards(game.id);
  const banner = updateBanner(releases);
  const dateFmt = dateFormatter(lang, "UTC");

  return (
    <article className="section" style={{ "--card-accent": game.accentColor } as React.CSSProperties}>
      {banner ? (
        <p className="update-banner" role="status">
          {g.updateAvailable}{" "}
          <a href={banner.htmlUrl} rel="noopener noreferrer">
            {banner.tag}
          </a>
        </p>
      ) : null}
      <p className="game-card-status">{t.status[game.status]}</p>
      <h1>{game.name}</h1>
      <p className="game-card-genre" lang="fr">
        {game.genre}
      </p>
      {game.coverKey ? (
        // eslint-disable-next-line @next/next/no-img-element -- fichier servi par /media, dimensions inconnues, URL locale ou Blob
        <img className="game-cover" src={getStorage().url(game.coverKey)} alt={game.coverAlt ?? ""} />
      ) : null}
      {game.placeholder ? (
        <p className="prose">{g.comingSoon}</p>
      ) : (
        <>
          <FrenchOnlyNotice lang={lang} />
          <p className="prose" lang="fr">
            {game.pitch}
          </p>
          {game.description.trim() && game.description.trim() !== game.pitch ? (
            <Markdown lang={lang} contentLang="fr">
              {game.description}
            </Markdown>
          ) : null}
        </>
      )}
      {game.externalUrl ? (
        <p>
          <a className="btn btn-primary" href={game.externalUrl} rel="noopener noreferrer">
            {g.visitSite(new URL(game.externalUrl).hostname)}
          </a>
        </p>
      ) : null}
      {game.status === "en-projet" ? (
        <section aria-labelledby="preinscription">
          <h2 id="preinscription">{g.preRegistration}</h2>
          <p className="prose">{g.preRegistrationIntro}</p>
          <SubscribeForm game={game.slug} gameName={game.name} lang={lang} />
        </section>
      ) : null}
      {releases.length > 0 ? (
        <section aria-labelledby="changelog">
          <h2 id="changelog">{g.changelog}</h2>
          <ul className="changelog">
            {releases.map((r) => (
              <li key={r.id}>
                <h3>
                  <a href={r.htmlUrl} rel="noopener noreferrer">
                    {r.name}
                  </a>{" "}
                  <small>
                    {r.tag}
                    {r.prerelease ? ` ${g.prerelease}` : ""} · {dateFmt.format(r.publishedAt)}
                  </small>
                </h3>
                {r.bodyMarkdown.trim() ? (
                  <Markdown lang={lang} contentLang="fr">
                    {r.bodyMarkdown}
                  </Markdown>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {leaderboards.length > 0 ? (
        <section aria-labelledby="classements">
          <h2 id="classements">{g.leaderboards}</h2>
          {leaderboards.map((lb) => (
            <div key={lb.key}>
              <h3>{lb.name}</h3>
              {lb.entries.length === 0 ? (
                <p>{g.noScore}</p>
              ) : (
                <table className="leaderboard">
                  <caption className="sr-only">{g.top10(lb.name)}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{g.rank}</th>
                      <th scope="col">{g.player}</th>
                      <th scope="col">{g.score}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lb.entries.map((e, i) => (
                      <tr key={i}>
                        <td>{e.rank}</td>
                        <th scope="row">{e.display_name}</th>
                        <td>{e.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </section>
      ) : null}
      <p>
        <Link href={l("/jeux")}>{g.allGames}</Link>
      </p>
    </article>
  );
}
