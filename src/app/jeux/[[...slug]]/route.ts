import { getLang } from "@/i18n/server";
import { getGame } from "@/lib/content/public";
import { legacyGameRedirect } from "@/lib/content/game-links";

type Ctx = { params: Promise<{ slug?: string[] }> };

/**
 * Anciennes pages publiques des jeux (`/jeux`, `/jeux/<slug>`, et `/en/...` réécrit ici par le proxy). Kalyos n'a plus de
 * page par jeu : redirection 302 vers le site du projet (`externalUrl`), sinon vers l'accueil. Jamais de 404.
 * `Location` relatif : l'hôte vu par le serveur derrière le reverse proxy n'est pas forcément l'hôte public.
 */
async function redirect(_req: Request, { params }: Ctx): Promise<Response> {
  const { slug } = await params;
  const lang = await getLang();
  const target = await legacyGameRedirect(lang, slug, async (s) => (await getGame(s))?.externalUrl);
  return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
}

export const GET = redirect;
export const HEAD = redirect;
