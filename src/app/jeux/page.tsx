import type { Metadata } from "next";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import GameGrid from "@/components/GameGrid";
import { getT } from "@/i18n/server";
import { getGames } from "@/lib/content/public";

export const revalidate = 60; // ISR (secondes) ; doit être un littéral

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.common.games, description: t.meta.gamesDescription };
}

export default async function JeuxPage() {
  const { lang, t } = await getT();
  const games = await getGames();
  return (
    <section className="section">
      <h1>{t.games.title}</h1>
      {games.length > 0 ? <FrenchOnlyNotice lang={lang} /> : null}
      <GameGrid games={games} lang={lang} />
    </section>
  );
}
