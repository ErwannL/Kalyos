import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { getGameById } from "@/lib/content/games";
import { listMedia } from "@/lib/media/upload";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import GameForm from "../GameForm";
import ImportReleases from "../ImportReleases";
import CrashKey from "./CrashKey";

export const generateMetadata = adminMetadata((t) => t.meta.editGame);

export default async function EditGamePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const lang = user.locale;
  const { id } = await params;
  const db = getDb();
  const [game, medias] = await Promise.all([getGameById(db, id), listMedia(db)]);
  if (!game) notFound();
  return (
    <section className="admin-card">
      <h1>{t.games.editTitle(game.name)}</h1>
      <p>
        <Link href="/admin/jeux">{t.games.backToGames}</Link>
      </p>
      <p className="admin-actions">
        <Link href={`/admin/jeux/${game.id}/succes`}>{t.games.achievements}</Link>
        <Link href={`/admin/jeux/${game.id}/classements`}>{t.games.leaderboards}</Link>
        <Link href={`/admin/crashs?jeu=${game.id}`}>{t.games.crashes}</Link>
      </p>
      <GameForm game={game} medias={medias} lang={lang} />
      <ImportReleases gameId={game.id} repo={game.githubRepo} lang={lang} />
      {user.role === "owner" && <CrashKey db={db} gameId={game.id} slug={game.slug} lang={lang} />}
    </section>
  );
}
