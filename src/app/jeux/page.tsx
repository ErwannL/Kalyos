import type { Metadata } from "next";
import GameGrid from "@/components/GameGrid";
import { getGames } from "@/lib/content/public";

export const revalidate = 60; // ISR (secondes) ; doit être un littéral

export const metadata: Metadata = {
  title: "Jeux",
  description: "Les jeux du studio Kalyos, en cours de création ou en projet.",
};

export default async function JeuxPage() {
  const games = await getGames();
  return (
    <section className="section">
      <h1>Nos jeux</h1>
      <GameGrid games={games} />
    </section>
  );
}
