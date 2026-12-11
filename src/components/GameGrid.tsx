import type { Game } from "@/db/schema";
import { type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { externalGameUrl } from "@/lib/content/game-links";
import Reveal from "./Reveal";

/**
 * Nom, genre et accroche viennent de l'admin : non traduits (affichés tels quels, avec `lang="fr"`).
 * Kalyos n'a plus de page par jeu : une carte renvoie directement au site du projet (`externalUrl`) ; un jeu sans site
 * (projet provisoire) reste affiché sans lien.
 */
export default function GameGrid({
  games,
  lang,
  githubUrls = {},
}: {
  games: Pick<Game, "slug" | "name" | "genre" | "pitch" | "status" | "accentColor" | "externalUrl">[];
  lang: Lang;
  /** Chapitre 2 : liens « Voir sur GitHub » autorisés (case cochée ET dernier audit accepté), par slug. Voir getPublicRepoLinks. */
  githubUrls?: Record<string, string>;
}) {
  const t = getDictionary(lang);
  if (games.length === 0) return <p className="prose">{t.games.empty}</p>;
  return (
    <ul className="game-grid">
      {games.map((g, i) => {
        const url = externalGameUrl(g.externalUrl);
        const githubUrl = githubUrls[g.slug];
        const style = { "--card-accent": g.accentColor } as React.CSSProperties;
        const content = (
          <>
            <span className="game-card-status">{t.status[g.status]}</span>
            <span className="game-card-name">{g.name}</span>
            <span className="game-card-genre" lang="fr">
              {g.genre}
            </span>
            <span className="game-card-pitch" lang="fr">
              {g.pitch}
            </span>
          </>
        );
        return (
          <li key={g.slug}>
            <Reveal delay={(i % 3) * 80}>
              {url ? (
                <a href={url} className="game-card" style={style} rel="noopener noreferrer" title={t.games.visitSite(new URL(url).host)}>
                  {content}
                </a>
              ) : (
                <div className="game-card" style={style}>
                  {content}
                </div>
              )}
              {/* Frère de la carte, pas dedans : un lien ne peut pas en contenir un autre. */}
              {githubUrl ? (
                <a href={githubUrl} className="game-card-github" rel="noopener noreferrer" aria-label={t.gameGithub.label(g.name)}>
                  {t.gameGithub.view}
                </a>
              ) : null}
            </Reveal>
          </li>
        );
      })}
    </ul>
  );
}
