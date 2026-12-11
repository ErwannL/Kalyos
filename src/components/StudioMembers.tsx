import { getDb } from "@/db/client";
import { listPublicGithubMembers } from "@/lib/github-members";
import type { Dictionary } from "@/i18n";

/** Membres du studio ayant donné leur accord pour afficher leur profil GitHub. Rien n'est rendu s'il n'y en a aucun. */
export default async function StudioMembers({ t }: { t: Dictionary }) {
  const members = await listPublicGithubMembers(getDb());
  if (members.length === 0) return null;
  return (
    <section className="studio-members" aria-labelledby="studio-github-title" data-testid="studio-github">
      <h2 id="studio-github-title">{t.studioGithub.title}</h2>
      <ul>
        {members.map((m) => (
          <li key={m.githubUsername}>
            {m.name} {"· "}
            <a href={`https://github.com/${m.githubUsername}`} rel="noopener noreferrer" aria-label={t.studioGithub.profileOf(m.name)}>
              @{m.githubUsername}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
