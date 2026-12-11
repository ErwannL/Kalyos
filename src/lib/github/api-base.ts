/**
 * Base de l'API GitHub. `GITHUB_API_URL` est réservée aux tests (faux serveur e2e) ; seules les URL http(s) sont acceptées,
 * toute autre valeur retombe sur l'API publique. Pas de slash final.
 */
export const DEFAULT_GITHUB_API = "https://api.github.com";

export function githubApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = env.GITHUB_API_URL?.trim();
  if (!raw) return DEFAULT_GITHUB_API;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return DEFAULT_GITHUB_API;
  } catch {
    return DEFAULT_GITHUB_API;
  }
  return raw.replace(/\/+$/, "");
}
