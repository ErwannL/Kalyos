import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { games } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { listProjects } from "@/lib/localize/service";
import CreateProjectForm from "./CreateProjectForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Localize (admin)", robots: { index: false, follow: false } };

export default async function LocalizePage() {
  await requireUser();
  const db = getDb();
  const [projects, gameList] = await Promise.all([listProjects(db), db.select({ id: games.id, name: games.name }).from(games).orderBy(asc(games.sortOrder), asc(games.name))]);
  const gameName = new Map(gameList.map((g) => [g.id, g.name]));
  return (
    <section className="admin-card admin-wide">
      <h1>Kalyos Localize</h1>
      <p>
        <Link href="/admin">Tableau de bord</Link>
      </p>
      <p>Import, traduction assistée et export des textes Unreal (String Table CSV, PO du Localization Dashboard).</p>
      <table>
        <caption className="sr-only">Projets de localisation</caption>
        <thead>
          <tr>
            <th scope="col">Projet</th>
            <th scope="col">Langues</th>
            <th scope="col">Jeu</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id}>
              <th scope="row">
                <Link href={`/admin/localize/${p.id}`}>{p.name}</Link>
              </th>
              <td>
                {p.sourceLang ?? "?"} → {p.targetLang}
              </td>
              <td>{p.gameId ? (gameName.get(p.gameId) ?? "—") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {projects.length === 0 && <p>Aucun projet.</p>}
      <CreateProjectForm games={gameList} />
    </section>
  );
}
