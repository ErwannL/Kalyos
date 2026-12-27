/**
 * Image d'aperçu des liens. L'adresse porte l'empreinte du contenu (`?v=`) pour que Discord redemande l'image quand elle change ;
 * elle ne choisit jamais ce qui est dessiné, et `/og-image.png` seul (anciens messages) donne l'image du moment.
 */
import { DEFAULT_LANG, isLang } from "@/i18n/config";
import { getGameTree } from "@/lib/content/public";
import { renderPreview } from "@/lib/share/image";
import { onceCache } from "@/lib/share/once";
import { buildPreview, previewFingerprint } from "@/lib/share/preview";
import { siteUrl } from "@/lib/subscriptions/emails";

export const dynamic = "force-dynamic";

// Une image par langue, plus celles d'avant le dernier changement : sans cache, une boucle de requêtes occuperait le serveur.
const images = onceCache<ArrayBuffer>(6);

export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const lang = query.get("lang");
  const preview = buildPreview(await getGameTree(), isLang(lang) ? lang : DEFAULT_LANG, siteUrl());
  const fingerprint = previewFingerprint(preview);
  const png = await images(fingerprint, () => renderPreview(preview));
  // Une image sans jeu peut venir d'une base injoignable : elle n'est jamais gardée longtemps.
  const current = query.get("v") === fingerprint && preview.items.length > 0;
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(png.byteLength),
      "Cache-Control": current ? "public, max-age=31536000, immutable" : "public, max-age=300",
    },
  });
}
