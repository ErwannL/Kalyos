"use client";

import type { Lang } from "@/i18n/config";

/**
 * Emplacement de l'agent Kalyos admin.
 * TODO : quand `src/components/agent/AgentChat.tsx` existera (autre branche), le brancher ici avec
 * `endpoint`, `lang`, `texts`, `suggestions` et
 * `renderCard={(card) => card.type === "chart" ? <ChartCardView card={card} lang={lang} /> : null}`,
 * puis retirer la liste statique et la note « pas encore connecté ».
 */
export default function AdminAgentPanel({
  lang,
  suggestionsTitle,
  suggestions,
  notConnected,
}: {
  lang: Lang;
  suggestionsTitle: string;
  suggestions: string[];
  notConnected: string;
}) {
  return (
    <div data-testid="admin-agent-panel" lang={lang}>
      <h2>{suggestionsTitle}</h2>
      <ul>
        {suggestions.map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ul>
      <p role="note">{notConnected}</p>
    </div>
  );
}
