import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { listMedia } from "@/lib/media/upload";
import { getStorage } from "@/lib/media/storage";
import MediaRow from "./MediaRow";
import UploadForm from "./UploadForm";

export const metadata: Metadata = { title: "Médias (admin)", robots: { index: false, follow: false } };

export default async function AdminMediasPage() {
  const user = await requireUser();
  const storage = getStorage();
  const medias = await listMedia(getDb());
  return (
    <section className="admin-card admin-wide">
      <h1>Médias</h1>
      <p>
        <Link href="/admin">Tableau de bord</Link>
      </p>
      <UploadForm />
      <table>
        <caption className="sr-only">Images téléversées</caption>
        <thead>
          <tr>
            <th scope="col">Aperçu</th>
            <th scope="col">Fichier</th>
            <th scope="col">Texte alternatif</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {medias.map((m) => (
            <MediaRow key={m.id} media={m} url={storage.url(m.storageKey)} canDelete={canDelete(user.role)} />
          ))}
        </tbody>
      </table>
      {medias.length === 0 && <p>Aucune image téléversée.</p>}
    </section>
  );
}
