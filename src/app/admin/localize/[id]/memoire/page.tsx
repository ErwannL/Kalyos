import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { canDelete } from "@/lib/auth/permissions";
import { DrizzleSeriesMemoryStore } from "@/lib/localize/db-store";
import { getProject } from "@/lib/localize/service";
import { GLOSSARY_CATEGORIES } from "@manga/series-memory";
import ConfirmDelete from "../../../_components/ConfirmDelete";
import { deleteCharacterAction, deleteExpressionAction, deleteGlossaryAction } from "../../actions";
import { CharacterForm, ExpressionForm, GlossaryForm } from "./MemoryForms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mémoire de la série (admin)", robots: { index: false, follow: false } };

export default async function MemoryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const db = getDb();
  const project = await getProject(db, id);
  if (!project) notFound();
  const store = new DrizzleSeriesMemoryStore(db);
  const [glossary, characters, expressions] = await Promise.all([store.listGlossary(id), store.listCharacters(id), store.listExpressions(id)]);
  const lang = project.targetLang;
  const del = canDelete(user.role);
  const fields = { projectId: id };

  return (
    <section className="admin-card admin-wide">
      <h1>Mémoire de {project.name}</h1>
      <p className="admin-actions">
        <Link href={`/admin/localize/${id}`}>Projet</Link>
      </p>
      <p>
        Cette mémoire est injectée dans le prompt de traduction (termes présents dans les textes uniquement) et vérifiée ensuite : un terme verrouillé
        est corrigé automatiquement. Rendus en langue cible : {lang}.
      </p>

      <h2>Glossaire</h2>
      <table>
        <caption className="sr-only">Glossaire</caption>
        <thead>
          <tr>
            <th scope="col">Terme</th>
            <th scope="col">Traduction ({lang})</th>
            <th scope="col">Verrouillé</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {glossary.map((g) => (
            <tr key={g.id}>
              <th scope="row">{g.sourceTerm}</th>
              <td>{g.translations[lang] ?? "—"}</td>
              <td>{g.locked ? "oui" : "non"}</td>
              <td>
                <details>
                  <summary>Modifier</summary>
                  <GlossaryForm projectId={id} lang={lang} categories={GLOSSARY_CATEGORIES} entry={g} />
                </details>
                {del && <ConfirmDelete action={deleteGlossaryAction} id={g.id} name={g.sourceTerm} fields={fields} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <GlossaryForm projectId={id} lang={lang} categories={GLOSSARY_CATEGORIES} />

      <h2>Personnages</h2>
      <table>
        <caption className="sr-only">Personnages</caption>
        <thead>
          <tr>
            <th scope="col">Nom</th>
            <th scope="col">Nom traduit ({lang})</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {characters.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.sourceName}</th>
              <td>{c.names[lang] ?? "—"}</td>
              <td>
                <details>
                  <summary>Modifier</summary>
                  <CharacterForm projectId={id} lang={lang} entry={c} />
                </details>
                {del && <ConfirmDelete action={deleteCharacterAction} id={c.id} name={c.sourceName} fields={fields} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <CharacterForm projectId={id} lang={lang} />

      <h2>Expressions récurrentes</h2>
      <table>
        <caption className="sr-only">Expressions récurrentes</caption>
        <thead>
          <tr>
            <th scope="col">Expression</th>
            <th scope="col">Rendu ({lang})</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {expressions.map((x) => (
            <tr key={x.id}>
              <th scope="row">{x.source}</th>
              <td>{x.renderings[lang] ?? "—"}</td>
              <td>
                <details>
                  <summary>Modifier</summary>
                  <ExpressionForm projectId={id} lang={lang} entry={x} />
                </details>
                {del && <ConfirmDelete action={deleteExpressionAction} id={x.id} name={x.source} fields={fields} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ExpressionForm projectId={id} lang={lang} />
    </section>
  );
}
