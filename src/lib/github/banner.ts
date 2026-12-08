export const UPDATE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

type Rel = { tag: string; name: string; htmlUrl: string; publishedAt: Date; prerelease: boolean };

/** Dernière release stable (hors prerelease), la plus récente d'abord. */
export function latestStableRelease<T extends Rel>(releases: T[]): T | null {
  let best: T | null = null;
  for (const r of releases) {
    if (r.prerelease) continue;
    if (!best || r.publishedAt.getTime() > best.publishedAt.getTime()) best = r;
  }
  return best;
}

/** Bandeau « Mise à jour disponible » : dernière release stable publiée depuis moins de 30 jours. */
export function updateBanner<T extends Rel>(releases: T[], now = new Date()): T | null {
  const latest = latestStableRelease(releases);
  if (!latest) return null;
  const age = now.getTime() - latest.publishedAt.getTime();
  return age < UPDATE_WINDOW_MS ? latest : null;
}
