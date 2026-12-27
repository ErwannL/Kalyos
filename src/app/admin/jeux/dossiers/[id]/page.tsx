import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { folderPaths, isWithin, listFolders } from "@/lib/content/folders";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import FolderForm from "../../FolderForm";

export const generateMetadata = adminMetadata((t) => t.meta.editFolder);

export default async function EditFolderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const { id } = await params;
  const folders = await listFolders(getDb());
  const folder = folders.find((f) => f.id === id);
  if (!folder) notFound();
  return (
    <section className="admin-card">
      <h1>{t.games.editTitle(folder.name)}</h1>
      <p>
        <Link href="/admin/jeux">{t.games.backToGames}</Link>
      </p>
      <FolderForm folder={folder} folders={folderPaths(folders).filter((o) => !isWithin(folders, o.id, folder.id))} lang={user.locale} />
    </section>
  );
}
