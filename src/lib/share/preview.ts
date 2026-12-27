/**
 * Aperçu d'un lien partagé (Discord, réseaux) : ce que disent la description et l'image, tiré des mêmes éléments que l'accueil.
 * Pur : le layout (balises) et la route de l'image partent du même contenu, donc de la même empreinte.
 */
import { createHash } from "node:crypto";
import { getDictionary } from "@/i18n";
import { DEFAULT_LANG, INTL_LOCALE, type Lang } from "@/i18n/config";
import { flattenGames, MAX_PER_LEVEL, type LevelItem } from "@/lib/content/tree";

/** À augmenter quand le dessin de l'image change : sans cela, Discord garderait l'ancienne à la même adresse. */
export const DESIGN_VERSION = 1;

export const OG_SIZE = { width: 1200, height: 630 };

export type PreviewItem = { kind: "game"; name: string; genre: string } | { kind: "folder"; name: string; count: number };

export type Preview = {
  lang: Lang;
  host: string;
  total: number;
  items: PreviewItem[];
};

export function buildPreview(tree: readonly LevelItem<{ name: string; genre: string }>[], lang: Lang, siteUrl: string): Preview {
  return {
    lang,
    host: new URL(siteUrl).host,
    total: flattenGames(tree).length,
    items: tree.slice(0, MAX_PER_LEVEL).map((i) =>
      i.kind === "game" ? { kind: "game", name: i.game.name, genre: i.game.genre } : { kind: "folder", name: i.name, count: i.count },
    ),
  };
}

export function previewDescription({ lang, total, items }: Preview): string {
  const meta = getDictionary(lang).meta;
  if (items.length === 0) return meta.siteDescriptionEmpty;
  return meta.siteDescription(total, new Intl.ListFormat(INTL_LOCALE[lang]).format(items.map((i) => i.name)));
}

/** Textes traduits portés par l'image. */
export function previewLabels({ lang, total, items }: Preview) {
  const meta = getDictionary(lang).meta;
  return {
    kicker: meta.ogImageKicker,
    tagline: meta.ogImageTagline,
    folder: meta.ogImageFolder,
    total: total > 0 ? meta.ogImageGames(total) : "",
    details: items.map((i) => (i.kind === "game" ? i.genre : meta.ogImageGames(i.count))),
  };
}

/** Change dès qu'un élément visible change (contenu, textes traduits, hôte, dessin). */
export function previewFingerprint(preview: Preview): string {
  return createHash("sha256")
    .update(JSON.stringify([DESIGN_VERSION, preview, previewLabels(preview)]))
    .digest("hex")
    .slice(0, 12);
}

export function previewImagePath(preview: Preview): string {
  const query = new URLSearchParams({ v: previewFingerprint(preview) });
  if (preview.lang !== DEFAULT_LANG) query.set("lang", preview.lang);
  return `/og-image.png?${query}`;
}
