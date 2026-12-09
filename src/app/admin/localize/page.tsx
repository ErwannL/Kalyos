import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { games } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { listProjects } from "@/lib/localize/service";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import CreateProjectForm from "./CreateProjectForm";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.localize);

export default async function LocalizePage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const l18 = t.localize;
  const db = getDb();
  const [projects, gameList] = await Promise.all([listProjects(db), db.select({ id: games.id, name: games.name }).from(games).orderBy(asc(games.sortOrder), asc(games.name))]);
  const gameName = new Map(gameList.map((g) => [g.id, g.name]));
  return (
    <section className="admin-card admin-wide">
      <h1>{l18.title}</h1>
      <p>
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      <p>{l18.intro}</p>
      <table>
        <caption className="sr-only">{l18.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{l18.project}</th>
            <th scope="col">{l18.languages}</th>
            <th scope="col">{t.common.game}</th>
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
      {projects.length === 0 && <p>{l18.none}</p>}
      <CreateProjectForm games={gameList} lang={user.locale} />
    </section>
  );
}
