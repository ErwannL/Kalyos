import { LANGS, isLang, type Lang } from "./config";

/** Langues demandées par un en-tête Accept-Language, de la préférée à la moins préférée (q décroissant, ordre conservé à q égal). */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => /^\s*q=([0-9.]+)\s*$/.exec(p)?.[1]).find((v) => v !== undefined);
      const quality = q === undefined ? 1 : Number(q);
      return { tag: tag.trim().toLowerCase(), quality: Number.isFinite(quality) ? quality : 0, index };
    })
    .filter((e) => e.tag && e.tag !== "*" && e.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index)
    .map((e) => e.tag);
}

/** Première langue prise en charge dans Accept-Language (`en-GB` donne `en`), ou null. */
export function preferredLang(header: string | null | undefined): Lang | null {
  for (const tag of parseAcceptLanguage(header)) {
    const base = tag.split("-")[0];
    if (isLang(base)) return base;
  }
  return null;
}

/**
 * Langue à SUGGÉRER (bandeau discret), jamais imposée : aucune redirection. Le choix mémorisé (cookie) prime sur
 * Accept-Language, qui ne sert qu'à la première visite. Retourne null s'il n'y a rien à suggérer.
 */
export function suggestLanguage(input: { current: Lang; cookie?: string | null; acceptLanguage?: string | null }): Lang | null {
  const wanted = isLang(input.cookie) ? input.cookie : preferredLang(input.acceptLanguage);
  if (!wanted || wanted === input.current) return null;
  return LANGS.includes(wanted) ? wanted : null;
}
