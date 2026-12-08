import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { getGameById } from "@/lib/content/games";
import { listMedia } from "@/lib/media/upload";
import GameForm from "../GameForm";
import ImportReleases from "../ImportReleases";

export const metadata: Metadata = { title: "Éditer un jeu", robots: { index: false, follow: false } };

export default async function EditGamePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const db = getDb();
  const [game, medias] = await Promise.all([getGameById(db, id), listMedia(db)]);
  if (!game) notFound();
  return (
    <section className="admin-card">
      <h1>Éditer {game.name}</h1>
      <p>
        <Link href="/admin/jeux">Retour aux jeux</Link>
      </p>
      <p className="admin-actions">
        <Link href={`/admin/jeux/${game.id}/succes`}>Succès</Link>
        <Link href={`/admin/jeux/${game.id}/classements`}>Classements</Link>
      </p>
      <GameForm game={game} medias={medias} />
      <ImportReleases gameId={game.id} repo={game.githubRepo} />
    </section>
  );
}
