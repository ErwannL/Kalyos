"use client";

import { useState, type ReactNode } from "react";
import { GAME_STATUSES, type GameStatus } from "@/db/schema";
import type { PlayMode } from "@/content/game-facts";
import { getDictionary } from "@/i18n";
import type { Lang } from "@/i18n/config";
import { countGames, filterSections, NO_FILTERS, type Filters, type Section } from "@/lib/content/game-filter";
import { SEARCH_FROM } from "@/lib/content/tree";
import GameCard, { type GameCardData } from "./GameCard";

export type ListedGame = GameCardData & { play: readonly PlayMode[] };

const hasMode = (sections: readonly Section<ListedGame>[], mode: PlayMode): boolean =>
  sections.some((s) => s.games.some((g) => g.play.includes(mode)) || hasMode(s.sub, mode));

/**
 * Titre, nombre de jeux, filtres et sections de « Tous les jeux ». Le serveur rend tout : sans JavaScript la page montre chaque
 * jeu, et les filtres (inutilisables) sont masqués en CSS.
 */
export default function GameBrowser({ sections, lang, notice }: { sections: Section<ListedGame>[]; lang: Lang; notice?: ReactNode }) {
  const t = getDictionary(lang);
  const g = t.games;
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  const total = countGames(sections);
  const searchable = total >= SEARCH_FROM;
  const shown = searchable ? filterSections(sections, filters) : sections;
  const found = countGames(shown);
  const hasFolders = sections.some((s) => s.name !== null);
  const modes = (["navigateur", "telechargement"] as const).filter((m) => hasMode(sections, m));
  const modeName = { navigateur: g.inBrowser, telechargement: g.toDownload };
  const sectionName = (s: Section<ListedGame>) => (s.name === null ? g.outsideFolders : <span lang="fr">{s.name}</span>);

  const renderSection = (s: Section<ListedGame>, depth: number) => {
    const titled = s.name !== null || hasFolders;
    const Heading = depth === 0 ? "h2" : depth === 1 ? "h3" : "h4";
    return (
      <section key={s.id} id={s.name === null ? undefined : s.id} className={depth === 0 ? "games-section" : "games-subsection"}>
        {titled ? (
          <Heading className="games-heading">
            {sectionName(s)}
            <span>{g.count(countGames([s]))}</span>
          </Heading>
        ) : null}
        {s.games.length > 0 ? (
          <ul className="games-cards">
            {s.games.map((game) => (
              <li key={game.slug}>
                <GameCard game={game} lang={lang} />
              </li>
            ))}
          </ul>
        ) : null}
        {s.sub.map((sub) => renderSection(sub, depth + 1))}
      </section>
    );
  };

  return (
    <>
      <div className="games-head">
        <h1>{g.title}</h1>
        {total > 0 ? (
          <p className="games-count" role="status">
            {g.count(found)}
          </p>
        ) : null}
      </div>
      {total > 0 ? notice : <p className="prose">{g.empty}</p>}

      {searchable ? (
        <div className="games-filters">
          <div className="games-fields">
            <label className="games-search">
              {g.searchLabel}
              <input type="search" value={filters.query} placeholder={g.searchPlaceholder} onChange={(e) => set({ query: e.target.value })} />
            </label>
            {modes.length > 0 ? (
              <label>
                {g.whereLabel}
                <select value={filters.play} onChange={(e) => set({ play: e.target.value as PlayMode | "" })}>
                  <option value="">{g.everywhere}</option>
                  {modes.map((m) => (
                    <option key={m} value={m}>
                      {modeName[m]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label>
              {g.statusLabel}
              <select value={filters.status} onChange={(e) => set({ status: e.target.value as GameStatus | "" })}>
                <option value="">{g.allStatuses}</option>
                {GAME_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t.status[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {hasFolders ? (
            <div className="games-chips" role="group" aria-label={g.folderFilter}>
              <button type="button" aria-pressed={filters.folder === ""} onClick={() => set({ folder: "" })}>
                {g.allFolders}
              </button>
              {sections.map((s) => (
                <button key={s.id} type="button" aria-pressed={filters.folder === s.id} onClick={() => set({ folder: s.id })}>
                  {sectionName(s)} <span>{countGames([s])}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {shown.map((s) => renderSection(s, 0))}

      {total > 0 && found === 0 ? (
        <div className="games-none">
          <p>{g.noResult}</p>
          <button type="button" className="btn" onClick={() => setFilters(NO_FILTERS)}>
            {g.reset}
          </button>
        </div>
      ) : null}
    </>
  );
}
