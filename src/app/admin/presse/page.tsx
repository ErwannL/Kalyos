import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { listAllGames } from "@/lib/content/games";
import { getPressAdmin } from "@/lib/content/press";
import { getStorage } from "@/lib/media/storage";
import { listMedia } from "@/lib/media/upload";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import PressForm from "./PressForm";

export const generateMetadata = adminMetadata((t) => t.meta.press);
export const dynamic = "force-dynamic";

export default async function AdminPressPage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const db = getDb();
  const [press, medias, games] = await Promise.all([getPressAdmin(db), listMedia(db), listAllGames(db)]);
  const kit = new Set(press.kitMediaIds);
  const shown = new Set(press.gameIds);
  const storage = getStorage();
  return (
    <section className="admin-card">
      <h1>{t.press.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
        <Link href="/presse">{t.common.publicPage}</Link>
        <Link href="/admin/medias">{t.press.media}</Link>
      </p>
      <PressForm
        lang={user.locale}
        studioText={press.settings.studioText}
        contact={press.settings.contact}
        media={medias.map((m) => ({ id: m.id, filename: m.filename, alt: m.alt, url: storage.url(m.storageKey), selected: kit.has(m.id) }))}
        games={games.map((g) => ({ id: g.id, name: g.name, published: g.published, selected: shown.has(g.id) }))}
      />
    </section>
  );
}
