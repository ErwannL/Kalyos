import type { GithubAudit } from "@/db/schema";

export const repoUrl = (repo: string) => `https://github.com/${repo}`;

/**
 * Le bouton « Voir sur GitHub » n'est affiché que si : la case est cochée, un repo est saisi, le dernier audit de CE repo
 * (insensible à la casse) est « accepte ». Fonction pure : appelée à l'enregistrement et à l'affichage.
 */
export function canShowRepoLink(
  game: { githubRepo: string | null; githubLinkPublic: boolean },
  latest: Pick<GithubAudit, "repo" | "verdict"> | null | undefined,
): boolean {
  if (!game.githubLinkPublic || !game.githubRepo || !latest) return false;
  return latest.verdict === "accepte" && latest.repo.toLowerCase() === game.githubRepo.toLowerCase();
}
