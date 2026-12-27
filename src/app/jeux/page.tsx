import type { Metadata } from "next";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import GameBrowser from "@/components/GameBrowser";
import { GAME_FACTS } from "@/content/game-facts";
import { getT } from "@/i18n/server";
import { toSections } from "@/lib/content/game-filter";
import { getGameTree } from "@/lib/content/public";
import { mapGames } from "@/lib/content/tree";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.games.title, description: t.games.description };
}

export default async function GamesPage() {
  const { lang } = await getT();
  // Seulement ce que les cartes et les filtres utilisent : le reste ne part pas au navigateur.
  const tree = mapGames(await getGameTree(), ({ slug, name, genre, pitch, status, accentColor }) => ({
    slug,
    name,
    genre,
    pitch,
    status,
    accentColor,
    play: Object.hasOwn(GAME_FACTS, slug) ? GAME_FACTS[slug]!.play : [],
  }));
  return (
    <div className="section games-page">
      <GameBrowser sections={toSections(tree)} lang={lang} notice={<FrenchOnlyNotice lang={lang} />} />
    </div>
  );
}
