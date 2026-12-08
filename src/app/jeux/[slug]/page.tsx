import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Markdown from "@/components/Markdown";
import { STATUT_LABELS } from "@/content/labels";
import { getGame, getGameSlugs } from "@/lib/content/public";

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

  return (
    <article className="section" style={{ "--card-accent": game.accentColor } as React.CSSProperties}>
      <p className="game-card-status">{STATUT_LABELS[game.status]}</p>
      <h1>{game.name}</h1>
      <p className="game-card-genre">{game.genre}</p>
      {game.coverKey ? (
        // eslint-disable-next-line @next/next/no-img-element -- fichier servi par /media, dimensions inconnues
        <img className="game-cover" src={`/media/${game.coverKey}`} alt={game.coverAlt ?? ""} />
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
      <p>
        <Link href="/jeux">Tous les jeux</Link>
      </p>
    </article>
  );
}
