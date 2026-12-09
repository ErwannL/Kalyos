import Link from "next/link";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { listMedia } from "@/lib/media/upload";
import { getStorage } from "@/lib/media/storage";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import MediaRow from "./MediaRow";
import UploadForm from "./UploadForm";

export const generateMetadata = adminMetadata((t) => t.meta.media);

export default async function AdminMediasPage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const storage = getStorage();
  const medias = await listMedia(getDb());
  return (
    <section className="admin-card admin-wide">
      <h1>{t.media.title}</h1>
      <p>
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      <UploadForm lang={user.locale} />
      <table>
        <caption className="sr-only">{t.media.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.media.preview}</th>
            <th scope="col">{t.media.file}</th>
            <th scope="col">{t.media.alt}</th>
            <th scope="col">{t.common.actions}</th>
          </tr>
        </thead>
        <tbody>
          {medias.map((m) => (
            <MediaRow key={m.id} media={m} url={storage.url(m.storageKey)} canDelete={canDelete(user.role)} lang={user.locale} />
          ))}
        </tbody>
      </table>
      {medias.length === 0 && <p>{t.media.none}</p>}
    </section>
  );
}
