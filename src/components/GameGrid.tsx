import Link from "next/link";
import type { Game } from "@/db/schema";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import Reveal from "./Reveal";

/** Nom, genre et accroche viennent de l'admin : non traduits (affichés tels quels, avec `lang="fr"`). */
export default function GameGrid({ games, lang }: { games: Game[]; lang: Lang }) {
  const t = getDictionary(lang);
  if (games.length === 0) return <p className="prose">{t.games.empty}</p>;
  return (
    <ul className="game-grid">
      {games.map((g, i) => (
        <li key={g.slug}>
          <Reveal delay={(i % 3) * 80}>
            <Link
              href={localizePath(lang, `/jeux/${g.slug}`)}
              className="game-card"
              style={{ "--card-accent": g.accentColor } as React.CSSProperties}
            >
              <span className="game-card-status">{t.status[g.status]}</span>
              <span className="game-card-name">{g.name}</span>
              <span className="game-card-genre" lang="fr">
                {g.genre}
              </span>
              <span className="game-card-pitch" lang="fr">
                {g.pitch}
              </span>
            </Link>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}
