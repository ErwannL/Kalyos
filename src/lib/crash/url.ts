/** Ligne `DataRouterUrl` prête à coller dans DefaultEngine.ini ([CrashReportClient]). */
export function dataRouterUrlLine(origin: string, slug: string, key: string): string {
  // Clé dans le chemin : le client Unreal ajoute lui-même « ?AppID=… » à DataRouterUrl, un « ?key= » y serait mal formé.
  return `DataRouterUrl="${origin}/api/crash/unreal/${slug}/${key}"`;
}

/** Origine publique d'après les en-têtes de la requête (affichage réservé à l'admin connecté). */
export function originFromHeaders(get: (n: string) => string | null): string {
  const host = (get("x-forwarded-host") ?? get("host") ?? "localhost:3000").split(",")[0]!.trim();
  const proto = (get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https")).split(",")[0]!.trim();
  return `${proto === "http" ? "http" : "https"}://${host}`;
}
