import Link from "next/link";
import { GAMES, STATUT_LABELS } from "@/content/games";
import Reveal from "./Reveal";

export default function GameGrid() {
  return (
    <ul className="game-grid">
      {GAMES.map((g, i) => (
        <li key={g.slug}>
          <Reveal delay={(i % 3) * 80}>
            <Link
              href={`/jeux/${g.slug}`}
              className="game-card"
              style={{ "--card-accent": g.couleur } as React.CSSProperties}
            >
              <span className="game-card-status">{STATUT_LABELS[g.statut]}</span>
              <span className="game-card-name">{g.nom}</span>
              <span className="game-card-genre">{g.genre}</span>
              <span className="game-card-pitch">{g.pitch}</span>
            </Link>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}
