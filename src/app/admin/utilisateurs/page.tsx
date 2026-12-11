import Link from "next/link";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { listUsers } from "@/lib/auth/users";
import { listMembersGithub } from "@/lib/github-members";
import CreateUserForm from "./CreateUserForm";
import MemberGithubForm from "./MemberGithubForm";

export const generateMetadata = adminMetadata((t) => t.meta.users);

export default async function UtilisateursPage() {
  const user = await requireRole("owner");
  const t = adminT(user.locale);
  const all = await listUsers(getDb());
  const gh = new Map((await listMembersGithub(getDb())).map((r) => [r.id, r]));
  return (
    <section className="admin-card">
      <h1>{t.users.title}</h1>
      <p>
        <Link href="/admin">{t.common.backToDashboard}</Link>
      </p>
      <table>
        <caption className="sr-only">{t.users.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.common.name}</th>
            <th scope="col">{t.common.email}</th>
            <th scope="col">{t.common.role}</th>
            <th scope="col">{t.githubMembers.column}</th>
          </tr>
        </thead>
        <tbody>
          {all.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{u.role === "owner" ? t.common.owner : t.common.editor}</td>
              <td>
                {(() => {
                  const g = gh.get(u.id);
                  return (
                    <>
                      {g?.githubUsername ? (
                        <p>
                          <a href={`https://github.com/${g.githubUsername}`} rel="noopener noreferrer">
                            {g.githubUsername}
                          </a>
                          {g.githubVerifiedAt && <> ({t.githubMembers.verifiedOn(g.githubVerifiedAt.toISOString().slice(0, 10))})</>}
                          <br />
                          <small data-testid={`github-public-${u.id}`}>{g.githubPublic ? t.githubMembers.shown : t.githubMembers.notShown}</small>
                        </p>
                      ) : (
                        <p>{t.githubMembers.none}</p>
                      )}
                      <MemberGithubForm lang={user.locale} userId={u.id} login={g?.githubUsername ?? null} />
                    </>
                  );
                })()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <CreateUserForm lang={user.locale} />
    </section>
  );
}
