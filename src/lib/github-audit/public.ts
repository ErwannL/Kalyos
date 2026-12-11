import { getDb } from "@/db/client";
import { canShowRepoLink, repoUrl } from "./link";
import { latestAudit } from "./store";

/**
 * Liens « Voir sur GitHub » à afficher en public : double contrôle à l'affichage (case cochée ET dernier audit du repo accepté),
 * au cas où un audit refusé arriverait après que la case a été cochée. Ne lève jamais (base inaccessible : aucun lien).
 */
export async function getPublicRepoLinks(
  games: { slug: string; githubRepo: string | null; githubLinkPublic: boolean }[],
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try {
    const db = getDb();
    for (const g of games) {
      if (!g.githubRepo || !g.githubLinkPublic) continue;
      if (canShowRepoLink(g, await latestAudit(db, g.githubRepo))) out[g.slug] = repoUrl(g.githubRepo);
    }
  } catch (e) {
    console.warn(`[github-audit] liens GitHub non affichés (${e instanceof Error ? e.message : String(e)}).`);
  }
  return out;
}
