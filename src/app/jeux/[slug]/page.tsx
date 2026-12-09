import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SubscribeForm from "@/components/SubscribeForm";
import Markdown from "@/components/Markdown";
import { STATUT_LABELS } from "@/content/labels";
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
  const game = await getGame(slug);
  if (!game) return { title: "Jeu introuvable" };
  return { title: game.name, description: game.placeholder ? "Bientôt dévoilé." : game.pitch };
}

export default async function GamePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game) notFound();
  const releases = await getGameReleases(game.id);
  const leaderboards = await getGameLeaderboards(game.id);
  const banner = updateBanner(releases);
  const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });

  return (
    <article className="section" style={{ "--card-accent": game.accentColor } as React.CSSProperties}>
      {banner ? (
        <p className="update-banner" role="status">
          Mise à jour disponible :{" "}
          <a href={banner.htmlUrl} rel="noopener noreferrer">
            {banner.tag}
          </a>
        </p>
      ) : null}
      <p className="game-card-status">{STATUT_LABELS[game.status]}</p>
      <h1>{game.name}</h1>
      <p className="game-card-genre">{game.genre}</p>
      {game.coverKey ? (
        // eslint-disable-next-line @next/next/no-img-element -- fichier servi par /media, dimensions inconnues, URL locale ou Blob
        <img className="game-cover" src={getStorage().url(game.coverKey)} alt={game.coverAlt ?? ""} />
      ) : null}
      {game.placeholder ? (
        <p className="prose">Bientôt dévoilé</p>
      ) : (
        <>
          <p className="prose">{game.pitch}</p>
          {game.description.trim() && game.description.trim() !== game.pitch ? (
            <Markdown>{game.description}</Markdown>
          ) : null}
        </>
      )}
      {game.externalUrl ? (
        <p>
          <a className="btn btn-primary" href={game.externalUrl} rel="noopener noreferrer">
            Voir le site {new URL(game.externalUrl).hostname}
          </a>
        </p>
      ) : null}
      {game.status === "en-projet" ? (
        <section aria-labelledby="preinscription">
          <h2 id="preinscription">Préinscription</h2>
          <p className="prose">Soyez prévenu(e) de l&apos;avancement de ce jeu.</p>
          <SubscribeForm game={game.slug} gameName={game.name} />
        </section>
      ) : null}
      {releases.length > 0 ? (
        <section aria-labelledby="changelog">
          <h2 id="changelog">Changelog</h2>
          <ul className="changelog">
            {releases.map((r) => (
              <li key={r.id}>
                <h3>
                  <a href={r.htmlUrl} rel="noopener noreferrer">
                    {r.name}
                  </a>{" "}
                  <small>
                    {r.tag}
                    {r.prerelease ? " (préversion)" : ""} · {dateFmt.format(r.publishedAt)}
                  </small>
                </h3>
                {r.bodyMarkdown.trim() ? <Markdown>{r.bodyMarkdown}</Markdown> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {leaderboards.length > 0 ? (
        <section aria-labelledby="classements">
          <h2 id="classements">Classements</h2>
          {leaderboards.map((lb) => (
            <div key={lb.key}>
              <h3>{lb.name}</h3>
              {lb.entries.length === 0 ? (
                <p>Aucun score pour l&apos;instant.</p>
              ) : (
                <table className="leaderboard">
                  <caption className="sr-only">Top 10 : {lb.name}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Rang</th>
                      <th scope="col">Joueur</th>
                      <th scope="col">Score</th>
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
        <Link href="/jeux">Tous les jeux</Link>
      </p>
    </article>
  );
}
