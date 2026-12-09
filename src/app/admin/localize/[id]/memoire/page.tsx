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
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { CharacterForm, ExpressionForm, GlossaryForm } from "./MemoryForms";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.localizeMemory);

export default async function MemoryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const m = t.localize.memory;
  const ul = user.locale;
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
      <h1>{m.title(project.name)}</h1>
      <p className="admin-actions">
        <Link href={`/admin/localize/${id}`}>{m.project}</Link>
      </p>
      <p>
        {m.intro(lang)}
      </p>

      <h2>{m.glossary}</h2>
      <table>
        <caption className="sr-only">{m.glossary}</caption>
        <thead>
          <tr>
            <th scope="col">{m.term}</th>
            <th scope="col">{m.translationIn(lang)}</th>
            <th scope="col">{m.locked}</th>
            <th scope="col">{t.common.actions}</th>
          </tr>
        </thead>
        <tbody>
          {glossary.map((g) => (
            <tr key={g.id}>
              <th scope="row">{g.sourceTerm}</th>
              <td>{g.translations[lang] ?? "—"}</td>
              <td>{g.locked ? m.lockedYes : m.lockedNo}</td>
              <td>
                <details>
                  <summary>{m.modify}</summary>
                  <GlossaryForm projectId={id} lang={lang} ui={ul} categories={GLOSSARY_CATEGORIES} entry={g} />
                </details>
                {del && <ConfirmDelete action={deleteGlossaryAction} id={g.id} name={g.sourceTerm} lang={ul} fields={fields} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <GlossaryForm projectId={id} lang={lang} ui={ul} categories={GLOSSARY_CATEGORIES} />

      <h2>{m.characters}</h2>
      <table>
        <caption className="sr-only">{m.characters}</caption>
        <thead>
          <tr>
            <th scope="col">{m.characterName}</th>
            <th scope="col">{m.translatedName(lang)}</th>
            <th scope="col">{t.common.actions}</th>
          </tr>
        </thead>
        <tbody>
          {characters.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.sourceName}</th>
              <td>{c.names[lang] ?? "—"}</td>
              <td>
                <details>
                  <summary>{m.modify}</summary>
                  <CharacterForm projectId={id} lang={lang} ui={ul} entry={c} />
                </details>
                {del && <ConfirmDelete action={deleteCharacterAction} id={c.id} name={c.sourceName} lang={ul} fields={fields} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <CharacterForm projectId={id} lang={lang} ui={ul} />

      <h2>{m.expressions}</h2>
      <table>
        <caption className="sr-only">{m.expressions}</caption>
        <thead>
          <tr>
            <th scope="col">{m.expression}</th>
            <th scope="col">{m.renderingIn(lang)}</th>
            <th scope="col">{t.common.actions}</th>
          </tr>
        </thead>
        <tbody>
          {expressions.map((x) => (
            <tr key={x.id}>
              <th scope="row">{x.source}</th>
              <td>{x.renderings[lang] ?? "—"}</td>
              <td>
                <details>
                  <summary>{m.modify}</summary>
                  <ExpressionForm projectId={id} lang={lang} ui={ul} entry={x} />
                </details>
                {del && <ConfirmDelete action={deleteExpressionAction} id={x.id} name={x.source} lang={ul} fields={fields} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ExpressionForm projectId={id} lang={lang} ui={ul} />
    </section>
  );
}
