import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getProject, listFiles } from "@/lib/localize/service";
import ConfirmDelete from "../../_components/ConfirmDelete";
import { deleteProjectAction } from "../actions";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import UploadForm from "./UploadForm";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.localizeProject);

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const l18 = t.localize;
  const { id } = await params;
  const db = getDb();
  const project = await getProject(db, id);
  if (!project) notFound();
  const files = await listFiles(db, id);
  return (
    <section className="admin-card admin-wide">
      <h1>{project.name}</h1>
      <p className="admin-actions">
        <Link href="/admin/localize">{l18.projectsLink}</Link>
        <Link href={`/admin/localize/${id}/memoire`}>{l18.memoryLink}</Link>
      </p>
      <p>
        {l18.languagesLine(project.sourceLang ?? "?", project.targetLang)}
        {project.description ? ` — ${project.description}` : ""}
      </p>
      <table>
        <caption className="sr-only">{l18.filesCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.media.file}</th>
            <th scope="col">{l18.format}</th>
            <th scope="col">{l18.entries}</th>
            <th scope="col">{l18.toTranslate}</th>
          </tr>
        </thead>
        <tbody>
          {files.map((f) => (
            <tr key={f.id}>
              <th scope="row">
                <Link href={`/admin/localize/fichiers/${f.id}`}>{f.name}</Link>
              </th>
              <td>{f.format.toUpperCase()}</td>
              <td>{f.entries}</td>
              <td>{f.pending}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {files.length === 0 && <p>{l18.noFiles}</p>}
      <UploadForm projectId={id} lang={user.locale} />
      {canDelete(user.role) && <ConfirmDelete action={deleteProjectAction} id={id} name={project.name} lang={user.locale} />}
    </section>
  );
}
