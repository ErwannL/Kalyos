import { getDb } from "@/db/client";
import { isolate } from "@/lib/dashboard";
import { loadAgentFeedback } from "@/lib/dashboard/agent-feedback";
import { getDictionary } from "@/i18n";
import type { Lang } from "@/i18n/config";
import { AgentFeedbackView } from "./AgentFeedbackView";

/** Bloc du tableau de bord : charge ses données lui-même, une erreur de lecture reste locale au bloc. */
export async function AgentFeedbackBlock({ lang }: { lang: Lang }) {
  const result = await isolate("Avis de l'assistant", () => loadAgentFeedback(getDb()));
  return <AgentFeedbackView result={result} t={getDictionary(lang).agent.adminFeedback} lang={lang} />;
}
