import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { folderPaths, listFolders } from "@/lib/content/folders";
import { listMedia } from "@/lib/media/upload";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import GameForm from "../GameForm";

export const generateMetadata = adminMetadata((t) => t.meta.newGame);

export default async function NewGamePage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const db = getDb();
  const [medias, folders] = await Promise.all([listMedia(db), listFolders(db)]);
  return (
    <section className="admin-card">
      <h1>{t.games.newTitle}</h1>
      <p>
        <Link href="/admin/jeux">{t.games.backToGames}</Link>
      </p>
      <GameForm folders={folderPaths(folders)} medias={medias} lang={user.locale} />
    </section>
  );
}
