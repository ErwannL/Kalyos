import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { listAllGames } from "@/lib/content/games";
import { getPressAdmin } from "@/lib/content/press";
import { getStorage } from "@/lib/media/storage";
import { listMedia } from "@/lib/media/upload";
import PressForm from "./PressForm";

export const metadata: Metadata = { title: "Espace presse (admin)", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminPressPage() {
  await requireUser();
  const db = getDb();
  const [press, medias, games] = await Promise.all([getPressAdmin(db), listMedia(db), listAllGames(db)]);
  const kit = new Set(press.kitMediaIds);
  const shown = new Set(press.gameIds);
  const storage = getStorage();
  return (
    <section className="admin-card">
      <h1>Espace presse</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
        <Link href="/presse">Voir la page publique</Link>
        <Link href="/admin/medias">Médias</Link>
      </p>
      <PressForm
        studioText={press.settings.studioText}
        contact={press.settings.contact}
        media={medias.map((m) => ({ id: m.id, filename: m.filename, alt: m.alt, url: storage.url(m.storageKey), selected: kit.has(m.id) }))}
        games={games.map((g) => ({ id: g.id, name: g.name, published: g.published, selected: shown.has(g.id) }))}
      />
    </section>
  );
}
