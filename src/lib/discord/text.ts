const ZWSP = "​";

/** Neutralise les mentions (@everyone, @here, <@id>, <@&id>, <#id>) dans un texte affiché sur Discord. */
export function neutralizeMentions(text: string): string {
  return text.replace(/@/g, `@${ZWSP}`).replace(/<([#!&]?)(\d)/g, `<${ZWSP}$1$2`);
}

export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max - 1).join("") + "…";
}

/** Supprime les caractères de contrôle (sauf retour à la ligne) et normalise les espaces de bord. */
export function cleanText(text: string): string {
  return text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim();
}

/** Extrait de notes de release : mentions neutralisées, bornée à `max` caractères. */
export function releaseExcerpt(markdown: string, max = 1000): string {
  return truncate(neutralizeMentions(cleanText(markdown)), max);
}
