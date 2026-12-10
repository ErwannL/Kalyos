/**
 * Liens vers les jeux. Kalyos n'est plus que le cube de présentation : la page d'un jeu ou d'un projet vit sur le site du
 * projet (`games.external_url`), jamais sur Kalyos. Logique pure, testée dans game-links.test.ts.
 */
import { localizePath, type Lang } from "@/i18n/config";

/** URL du site du projet si elle est utilisable comme lien (http ou https, hôte présent), sinon `null`. */
export function externalGameUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

/**
 * Cible de la redirection 302 d'une ancienne URL `/jeux`, `/jeux/<slug>` (ou `/en/...`) : le site du jeu s'il est connu et
 * publié, sinon l'accueil dans la langue demandée. Ne renvoie jamais d'erreur (une base inaccessible mène à l'accueil).
 */
export async function legacyGameRedirect(
  lang: Lang,
  segments: readonly string[] | undefined,
  findExternalUrl: (slug: string) => Promise<string | null | undefined>,
): Promise<string> {
  const home = localizePath(lang, "/");
  if (!segments || segments.length !== 1) return home;
  const slug = segments[0]!;
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) return home;
  try {
    return externalGameUrl(await findExternalUrl(slug)) ?? home;
  } catch {
    return home;
  }
}
