import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { listMedia } from "@/lib/media/upload";
import GameForm from "../GameForm";

export const metadata: Metadata = { title: "Nouveau jeu", robots: { index: false, follow: false } };

export default async function NewGamePage() {
  await requireUser();
  const medias = await listMedia(getDb());
  return (
    <section className="admin-card">
      <h1>Nouveau jeu</h1>
      <p>
        <Link href="/admin/jeux">Retour aux jeux</Link>
      </p>
      <GameForm medias={medias} />
    </section>
  );
}
