import type { Source } from "./protocol";
import type { ToolSource } from "./types";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

/**
 * Sources affichées sous une réponse : celles sans `citedBy`, plus celles que la réponse cite vraiment. Si elle n'en cite aucune
 * (« Kalyos a six projets »), toutes restent, sauf les liens GitHub, qui ne répondent qu'à une question sur le code.
 */
export function shownSources(sources: readonly ToolSource[], text: string): Source[] {
  const answer = fold(text);
  const cited = sources.filter((s) => !s.citedBy || s.citedBy.some((c) => c !== "" && answer.includes(fold(c))));
  const kept = cited.length > 0 ? cited : sources.filter((s) => s.kind !== "github");
  return kept.map((s) => {
    const source = { ...s };
    delete source.citedBy;
    if (source.updatedAt === undefined) delete source.updatedAt;
    return source;
  });
}
