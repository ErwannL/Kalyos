/**
 * Politique de liens des réponses de l'assistant (docs/agents.md sections 8 et 12), côté client.
 * Un lien n'est cliquable que s'il est un chemin interne ou une URL https strictement présente dans les sources du message.
 * Tout autre lien est rendu comme du texte, sans `href`.
 */
import type { Source } from "@/lib/agents/core/protocol";

// Caractères de contrôle et espaces : jamais dans un lien légitime (contournements de type « /\t/evil »).
const FORBIDDEN_CHARS = /[\u0000- \u007f-\u009f\\]/;

/** Chemin interne : commence par un seul `/`, ni `//`, ni barre oblique inverse. */
export function isInternalPath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !FORBIDDEN_CHARS.test(href);
}

export function isAllowedLink(href: string | null | undefined, sources: readonly Pick<Source, "url">[]): boolean {
  if (typeof href !== "string" || href === "") return false;
  if (isInternalPath(href)) return true;
  return href.startsWith("https://") && sources.some((s) => s.url === href);
}
