import Link from "next/link";
import type { CSSProperties } from "react";
import type { Game } from "@/db/schema";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";

export type GameCardData = Pick<Game, "slug" | "name" | "genre" | "pitch" | "status" | "accentColor">;

/** Carte d'un jeu : elle ouvre sa fiche. Nom, genre et accroche viennent de l'admin : non traduits, affichés avec `lang="fr"`. */
export default function GameCard({ game: g, lang }: { game: GameCardData; lang: Lang }) {
  const t = getDictionary(lang);
  return (
    <Link href={localizePath(lang, `/jeux/${g.slug}`)} className="game-card" style={{ "--card-accent": g.accentColor } as CSSProperties}>
      <span className="game-card-status">{t.status[g.status]}</span>
      <span className="game-card-name">{g.name}</span>
      <span className="game-card-genre" lang="fr">
        {g.genre}
      </span>
      <span className="game-card-pitch" lang="fr">
        {g.pitch}
      </span>
    </Link>
  );
}
