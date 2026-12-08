import Link from "next/link";
import type { Game } from "@/db/schema";
import { STATUT_LABELS } from "@/content/labels";
import Reveal from "./Reveal";

export default function GameGrid({ games }: { games: Game[] }) {
  if (games.length === 0) return <p className="prose">Aucun jeu à afficher pour le moment.</p>;
  return (
    <ul className="game-grid">
      {games.map((g, i) => (
        <li key={g.slug}>
          <Reveal delay={(i % 3) * 80}>
            <Link
              href={`/jeux/${g.slug}`}
              className="game-card"
              style={{ "--card-accent": g.accentColor } as React.CSSProperties}
            >
              <span className="game-card-status">{STATUT_LABELS[g.status]}</span>
              <span className="game-card-name">{g.name}</span>
              <span className="game-card-genre">{g.genre}</span>
              <span className="game-card-pitch">{g.pitch}</span>
            </Link>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}
