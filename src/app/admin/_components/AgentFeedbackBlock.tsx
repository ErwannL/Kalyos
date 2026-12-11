import { getDb } from "@/db/client";
import { isolate } from "@/lib/dashboard";
import { loadAgentFeedback } from "@/lib/dashboard/agent-feedback";
import type { Role } from "@/db/schema";
import { agentFeedbackEn } from "@/i18n/agent-feedback-en";
import { agentFeedbackFr } from "@/i18n/agent-feedback-fr";
import type { Lang } from "@/i18n/config";
import { AgentFeedbackView } from "./AgentFeedbackView";

/** Bloc du tableau de bord : charge ses données lui-même, une erreur de lecture reste locale au bloc. */
export async function AgentFeedbackBlock({ lang, role }: { lang: Lang; role: Role }) {
  const result = await isolate("Avis de l'assistant", () => loadAgentFeedback(getDb(), role));
  return <AgentFeedbackView result={result} t={lang === "en" ? agentFeedbackEn : agentFeedbackFr} lang={lang} />;
}
