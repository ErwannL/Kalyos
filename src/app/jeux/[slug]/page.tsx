import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GAMES, STATUT_LABELS, getGame } from "@/content/games";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return GAMES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const game = getGame(slug);
  if (!game) return { title: "Jeu introuvable" };
  return { title: game.nom, description: game.placeholder ? "Bientôt dévoilé." : game.pitch };
}

export default async function GamePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const game = getGame(slug);
  if (!game) notFound();

  return (
    <article className="section" style={{ "--card-accent": game.couleur } as React.CSSProperties}>
      <p className="game-card-status">{STATUT_LABELS[game.statut]}</p>
      <h1>{game.nom}</h1>
      <p className="game-card-genre">{game.genre}</p>
      {game.placeholder ? (
        <p className="prose">Bientôt dévoilé</p>
      ) : (
        <p className="prose">{game.pitch}</p>
      )}
      {game.lien ? (
        <p>
          <a className="btn btn-primary" href={game.lien} rel="noopener noreferrer">
            Préinscription sur ascendrya.com
          </a>
        </p>
      ) : null}
      <p>
        <Link href="/jeux">Tous les jeux</Link>
      </p>
    </article>
  );
}
