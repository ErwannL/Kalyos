import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { getProject, listFiles } from "@/lib/localize/service";
import ConfirmDelete from "../../_components/ConfirmDelete";
import { deleteProjectAction } from "../actions";
import UploadForm from "./UploadForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Projet Localize (admin)", robots: { index: false, follow: false } };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const db = getDb();
  const project = await getProject(db, id);
  if (!project) notFound();
  const files = await listFiles(db, id);
  return (
    <section className="admin-card admin-wide">
      <h1>{project.name}</h1>
      <p className="admin-actions">
        <Link href="/admin/localize">Projets</Link>
        <Link href={`/admin/localize/${id}/memoire`}>Glossaire, personnages, expressions</Link>
      </p>
      <p>
        Langues : {project.sourceLang ?? "?"} → {project.targetLang}
        {project.description ? ` — ${project.description}` : ""}
      </p>
      <table>
        <caption className="sr-only">Fichiers importés</caption>
        <thead>
          <tr>
            <th scope="col">Fichier</th>
            <th scope="col">Format</th>
            <th scope="col">Entrées</th>
            <th scope="col">À traduire</th>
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
      {files.length === 0 && <p>Aucun fichier importé.</p>}
      <UploadForm projectId={id} />
      {canDelete(user.role) && <ConfirmDelete action={deleteProjectAction} id={id} name={project.name} />}
    </section>
  );
}
