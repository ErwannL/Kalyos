import type { Metadata } from "next";
import GameGrid from "@/components/GameGrid";

export const metadata: Metadata = {
  title: "Jeux",
  description: "Les jeux du studio Kalyos, en cours de création ou en projet.",
};

export default function JeuxPage() {
  return (
    <section className="section">
      <h1>Nos jeux</h1>
      <GameGrid />
    </section>
  );
}
