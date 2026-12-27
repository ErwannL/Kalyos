"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, type MouseEvent, type RefObject } from "react";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { CUBE_STOP_KEY } from "@/lib/cube/gesture";
import type { FolderNode, LevelItem } from "@/lib/content/tree";
import GameCard, { type GameCardData } from "./GameCard";
import Reveal from "./Reveal";

/** Adresse d'un niveau : l'accueil (`undefined`) ou un dossier. */
export type LevelHref = (folderSlug: string | undefined) => string;

/**
 * Nouvelle entrée d'historique pour un niveau. Elle reprend l'arrêt du cube de l'entrée courante, et rien d'autre : Next ne suivrait
 * pas l'adresse d'un état qui porte déjà ses propres clés.
 */
export function pushLevel(href: string) {
  const stop = (window.history.state as Record<string, unknown> | null)?.[CUBE_STOP_KEY];
  window.history.pushState(stop === undefined ? null : { [CUBE_STOP_KEY]: stop }, "", href);
}

/**
 * Change de niveau sur place (le bouton Retour du navigateur revient au précédent) et donne le focus au nouvel en-tête, pour que
 * le clavier et le lecteur d'écran suivent : la carte qui avait le focus disparaît.
 */
export function useLevel(folderSlug: string | undefined) {
  const titleRef = useRef<HTMLHeadingElement & HTMLParagraphElement>(null);
  const wanted = useRef(false);
  useEffect(() => {
    if (!wanted.current) return;
    wanted.current = false;
    // Pas de saut de page : on ne défile que si l'en-tête est sorti de l'écran.
    titleRef.current?.focus({ preventScroll: true });
    titleRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [folderSlug]);
  const open = useCallback((href: string) => {
    wanted.current = true;
    pushLevel(href);
  }, []);
  return { titleRef, open };
}

/** Un clic simple ouvre sur place ; avec une touche (nouvel onglet…), le lien garde son comportement. */
function inPlace(e: MouseEvent, open: () => void) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  open();
}

type HeadProps = {
  lang: Lang;
  /** Dossiers ouverts depuis l'accueil, le dernier étant celui qu'on regarde. */
  trail: readonly FolderNode<GameCardData>[];
  /** Nombre de jeux du site. */
  total: number;
  levelHref: LevelHref;
  open: (href: string) => void;
  titleRef: RefObject<(HTMLHeadingElement & HTMLParagraphElement) | null>;
};

/** En-tête d'un niveau : « Nos jeux · 7 jeux », ou le retour, le chemin et le nom du dossier. */
export function LevelHead({ lang, trail, total, levelHref, open, titleRef, as: Title, id }: HeadProps & { as: "h2" | "p"; id?: string }) {
  const t = getDictionary(lang).home;
  const folder = trail.at(-1);
  const back = levelHref(trail.at(-2)?.slug);
  return (
    <div className="level-head">
      {folder ? (
        <>
          <a className="level-back" href={back} onClick={(e) => inPlace(e, () => open(back))}>
            {t.level.back}
          </a>
          <span className="level-trail">
            {t.level.root}
            {trail.slice(0, -1).map((f) => (
              <span key={f.id} lang="fr">
                {" / "}
                {f.name}
              </span>
            ))}
            {" /"}
          </span>
        </>
      ) : null}
      <Title className="level-title" ref={titleRef} id={id} tabIndex={-1} lang={folder ? "fr" : undefined}>
        {folder ? folder.name : t.gamesTitle}
      </Title>
      <span className="level-count">{t.level.games(folder ? folder.count : total)}</span>
    </div>
  );
}

function FolderCard({ folder, lang, href, open }: { folder: FolderNode<GameCardData>; lang: Lang; href: string; open: (href: string) => void }) {
  const t = getDictionary(lang).home.level;
  return (
    <a className="game-card folder-card" href={href} aria-label={t.open(folder.name, folder.count)} onClick={(e) => inPlace(e, () => open(href))}>
      <span className="game-card-status">{t.folder}</span>
      <span className="game-card-name" lang="fr">
        {folder.name}
      </span>
      <span className="game-card-genre">{t.games(folder.count)}</span>
      <span className="game-card-pitch" lang="fr">
        {folder.items.map((i) => (i.kind === "game" ? i.game.name : i.name)).join(", ")}
      </span>
    </a>
  );
}

/** Vue d'un niveau (accueil ou dossier) en HTML réel : version légère et contenu accessible du cube. */
export default function GameGrid({
  tree,
  trail,
  total,
  lang,
  levelHref,
}: Pick<HeadProps, "trail" | "total" | "lang" | "levelHref"> & { tree: readonly LevelItem<GameCardData>[] }) {
  const t = getDictionary(lang);
  const folder = trail.at(-1);
  const items = folder ? folder.items : tree;
  const { titleRef, open } = useLevel(folder?.slug);
  return (
    <>
      <LevelHead lang={lang} trail={trail} total={total} levelHref={levelHref} open={open} titleRef={titleRef} as="h2" id="jeux-titre" />
      {items.length === 0 ? (
        <p className="prose">{t.games.empty}</p>
      ) : (
        <>
          <ul className="game-grid">
            {items.map((item, i) => (
              <li key={item.kind === "game" ? item.game.slug : item.id}>
                <Reveal delay={(i % 3) * 80}>
                  {item.kind === "game" ? (
                    <GameCard game={item.game} lang={lang} />
                  ) : (
                    <FolderCard folder={item} lang={lang} href={levelHref(item.slug)} open={open} />
                  )}
                </Reveal>
              </li>
            ))}
          </ul>
          <p className="games-all">
            <Link className="btn btn-primary" href={localizePath(lang, "/jeux")}>
              {t.home.level.seeAll(total)}
            </Link>
          </p>
        </>
      )}
    </>
  );
}
