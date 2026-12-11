import Link from "next/link";
import { getDb } from "@/db/client";
import type { GithubAudit } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { listAllGames } from "@/lib/content/games";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { canShowRepoLink, listGithubAudits, type AuditWithReasons } from "@/lib/github-audit";
import ImportForm from "./ImportForm";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.githubLinks.title);

const day = (d: Date) => d.toISOString().slice(0, 10);

export default async function GithubLinksPage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const g = t.githubLinks;
  const db = getDb();
  const [allGames, latest] = await Promise.all([listAllGames(db), listGithubAudits(db, { latestOnly: true })]);
  const byKey = new Map(latest.map((a) => [a.repoKey, a]));
  const withRepo = allGames.filter((x) => x.githubRepo);
  const usedKeys = new Set(withRepo.map((x) => x.githubRepo!.toLowerCase()));
  const orphans = latest.filter((a) => !usedKeys.has(a.repoKey));
  const reasonLabel = (code: string) => g.reasonLabels[code as keyof typeof g.reasonLabels] ?? code;

  const status = (a: AuditWithReasons | undefined) =>
    !a ? (
      g.notAudited
    ) : a.verdict === "accepte" ? (
      g.accepted(day(a.createdAt))
    ) : (
      <>
        {g.refused(day(a.createdAt))}
        <ul className="admin-reasons">
          {a.reasons.map((r, i) => (
            <li key={i}>
              {reasonLabel(r.code)} : {r.detail}
            </li>
          ))}
        </ul>
      </>
    );

  return (
    <section className="admin-card admin-wide">
      <h1 data-tour="admin-github-audits">{g.title}</h1>
      <p>
        <Link href="/admin">{g.back}</Link>
      </p>
      {withRepo.length === 0 ? (
        <p>{g.noGames}</p>
      ) : (
        <table>
          <caption className="sr-only">{g.caption}</caption>
          <thead>
            <tr>
              <th scope="col">{g.colGame}</th>
              <th scope="col">{g.colRepo}</th>
              <th scope="col">{g.colChecked}</th>
              <th scope="col">{g.colVisible}</th>
              <th scope="col">{g.colAudit}</th>
              <th scope="col">{g.colReport}</th>
            </tr>
          </thead>
          <tbody>
            {withRepo.map((x) => {
              const a = byKey.get(x.githubRepo!.toLowerCase());
              return (
                <tr key={x.id}>
                  <th scope="row">
                    <Link href={`/admin/jeux/${x.id}`}>{x.name}</Link>
                  </th>
                  <td>{x.githubRepo}</td>
                  <td>{x.githubLinkPublic ? g.yes : g.no}</td>
                  <td>{canShowRepoLink(x, a as GithubAudit | undefined) ? g.yes : g.no}</td>
                  <td>{status(a)}</td>
                  <td>{a ? <Link href={`/admin/liens-github/${a.id}`}>{g.viewReport}</Link> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <h2>{g.orphansTitle}</h2>
      {orphans.length === 0 ? (
        <p>{g.orphansEmpty}</p>
      ) : (
        <ul>
          {orphans.map((a) => (
            <li key={a.id}>
              {a.repo} : {status(a)} <Link href={`/admin/liens-github/${a.id}`}>{g.viewReport}</Link>
            </li>
          ))}
        </ul>
      )}
      {user.role === "owner" ? <ImportForm lang={user.locale} /> : <p>{g.import.ownerOnly}</p>}
    </section>
  );
}
