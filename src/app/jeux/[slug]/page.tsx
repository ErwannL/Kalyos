import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type CSSProperties } from "react";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import GameCard from "@/components/GameCard";
import GameTrailer from "@/components/GameTrailer";
import { LatestNews, VersionFact } from "@/components/GameUpdate";
import Markdown from "@/components/Markdown";
import { GAME_FACTS } from "@/content/game-facts";
import { GAME_TRAILERS } from "@/content/game-trailers";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { externalGameUrl, playAction } from "@/lib/content/game-links";
import { getGame, getGameLeaderboards, getGameTree } from "@/lib/content/public";
import { findFolder, gameTrail } from "@/lib/content/tree";
import { getPublicRepoLinks } from "@/lib/github-audit/public";
import { getStorage } from "@/lib/media/storage";

type Params = { slug: string };

const findGame = async (slug: string) => (/^[a-z0-9-]{1,64}$/.test(slug) ? getGame(slug) : null);

// Rendu à la demande uniquement (pas de generateStaticParams ni de revalidate) : voir dynamic-rendering.test.ts.
export async function generateMetadata({ params }: { params: Promise<Params> }, parent: ResolvingMetadata): Promise<Metadata> {
  const { t } = await getT();
  const game = await findGame((await params).slug);
  if (!game) return {};
  const title = game.name;
  const description = game.placeholder ? t.games.comingSoon : game.pitch;
  // Next remplace `openGraph` et `twitter` en entier : on repart de ceux du layout pour garder l'image et le reste.
  const { openGraph, twitter } = await parent;
  return {
    title,
    description,
    openGraph: { ...openGraph, title, description },
    twitter: { ...twitter, title, description },
  };
}

export default async function GamePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const { lang, t } = await getT();
  const g = t.games;
  const l = (p: string) => localizePath(lang, p);
  const game = await findGame(slug);
  // Ancienne adresse, jeu retiré ou nom mal tapé : la liste, jamais une erreur.
  if (!game) redirect(l("/jeux"));

  const [tree, leaderboards, repoLinks] = await Promise.all([getGameTree(), getGameLeaderboards(game.id), getPublicRepoLinks([game])]);
  const trail = gameTrail(tree, game.slug);
  const folder = trail.at(-1);
  const neighbours = folder
    ? (findFolder(tree, (f) => f.id === folder.id)?.at(-1)?.items ?? []).flatMap((i) => (i.kind === "game" && i.game.slug !== game.slug ? [i.game] : []))
    : [];
  const facts = Object.hasOwn(GAME_FACTS, game.slug) ? GAME_FACTS[game.slug] : undefined;
  const trailer = !game.placeholder && Object.hasOwn(GAME_TRAILERS, game.slug) ? GAME_TRAILERS[game.slug] : undefined;
  const url = game.placeholder ? null : externalGameUrl(game.externalUrl);
  const action = { play: g.play, download: g.downloadGame, site: g.gameSite }[playAction(facts?.play, game.status)];
  const repoUrl = repoLinks[game.slug];
  const rows = [
    [g.players, facts?.players?.text],
    [g.price, facts?.price],
    [g.whereLabel, facts?.platforms],
    [g.accountLabel, facts?.account],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <article className="section fiche" style={{ "--card-accent": game.accentColor } as CSSProperties}>
      <nav aria-label={g.breadcrumb}>
        <ol className="fiche-trail">
          <li>
            <Link href={l("/jeux")}>{t.common.games}</Link>
          </li>
          {trail.map((f) => (
            <li key={f.id}>
              <Link href={l(`/jeux#${f.slug}`)} lang="fr">
                {f.name}
              </Link>
            </li>
          ))}
          <li aria-current="page">{game.name}</li>
        </ol>
      </nav>

      <div className="fiche-hero">
        {game.coverKey && !trailer ? (
          // eslint-disable-next-line @next/next/no-img-element -- fichier servi par /media, dimensions inconnues, URL locale ou Blob
          <img className="fiche-cover" src={getStorage().url(game.coverKey)} alt={game.coverAlt ?? ""} />
        ) : null}
        <div className="fiche-panel">
          <p className="fiche-kicker">
            {t.status[game.status]} · <span lang="fr">{game.genre}</span>
          </p>
          <h1>{game.name}</h1>
          {game.placeholder ? (
            <p>{g.comingSoon}</p>
          ) : (
            <>
              <p lang="fr">{game.pitch}</p>
              <div className="fiche-action">
                {url ? (
                  <a className="btn btn-primary" href={url} rel="noopener noreferrer">
                    {action}
                  </a>
                ) : (
                  <p>{g.noAddress}</p>
                )}
              </div>
            </>
          )}
        </div>
        {/* Après le bouton « Jouer » : sur téléphone, il reste visible sans défiler. */}
        {trailer ? (
          <GameTrailer
            key={trailer.video}
            trailer={trailer}
            texts={{
              label: g.trailer(game.name),
              watch: g.watchTrailer,
              length: g.trailerLength(trailer.seconds),
              failed: g.trailerFailed,
              warning: trailer.flashes ? g.trailerFlashes : undefined,
            }}
          />
        ) : null}
      </div>

      {game.placeholder ? null : (
        <>
          <FrenchOnlyNotice lang={lang} />
          <h2 className="sr-only">{g.facts}</h2>
          <dl className="fiche-facts">
            {rows.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd lang="fr">{value}</dd>
              </div>
            ))}
            <Suspense fallback={<div className="fiche-pending" aria-hidden="true" />}>
              <VersionFact slug={game.slug} lang={lang} />
            </Suspense>
            {repoUrl ? (
              <div>
                <dt>{g.code}</dt>
                <dd>
                  <a href={repoUrl} rel="noopener noreferrer" aria-label={t.gameGithub.label(game.name)}>
                    {t.gameGithub.view}
                  </a>
                </dd>
              </div>
            ) : null}
          </dl>
          {game.description.trim() && game.description.trim() !== game.pitch ? (
            <Markdown lang={lang} contentLang="fr">
              {game.description}
            </Markdown>
          ) : null}
          <Suspense fallback={null}>
            <LatestNews slug={game.slug} lang={lang} />
          </Suspense>
        </>
      )}

      {leaderboards.length > 0 ? (
        <section aria-labelledby="classements">
          <h2 id="classements">{g.leaderboards}</h2>
          {leaderboards.map((lb) => (
            <div key={lb.key} className="fiche-board">
              <h3 lang="fr">{lb.name}</h3>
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

      {neighbours.length > 0 ? (
        <section aria-labelledby="meme-dossier">
          <h2 id="meme-dossier">{g.sameFolder}</h2>
          <ul className="games-cards">
            {neighbours.map((n) => (
              <li key={n.slug}>
                <GameCard game={n} lang={lang} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
