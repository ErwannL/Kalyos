"use client";

import AgentChat from "@/components/agent/AgentChat";
import { agentEn } from "@/i18n/agent-en";
import { agentFr, type AgentDictionary } from "@/i18n/agent-fr";
import type { Lang } from "@/i18n/config";
import type { ChartCard } from "@/lib/agents/admin/tools/stats";
import ChartCardView from "./ChartCardView";

const isChart = (card: { type: string }): card is ChartCard => card.type === "chart" && Array.isArray((card as { points?: unknown }).points);

/**
 * Agent Kalyos admin : le chat du socle (AgentChat) branché sur `/api/agent/admin`. Les textes de l'interface viennent du
 * dictionnaire commun `agent.*`, avec un titre et un message d'accueil propres à l'admin. Les cartes « chart » de getStats
 * sont rendues par ChartCardView ; les cartes de confirmation par le socle.
 */
export default function AdminAgentPanel({ lang, title, empty, suggestions }: { lang: Lang; title: string; empty: string; suggestions: string[] }) {
  const base: AgentDictionary = lang === "en" ? agentEn : agentFr;
  const texts: AgentDictionary = { ...base, panel: { ...base.panel, title }, messages: { ...base.messages, empty } };
  return (
    <div data-testid="admin-agent-panel">
      <AgentChat
        endpoint="/api/agent/admin"
        lang={lang}
        texts={texts}
        suggestions={suggestions.slice(0, 3)}
        hideTitle
        renderCard={(card) => (isChart(card) ? <ChartCardView card={card} lang={lang} /> : null)}
      />
    </div>
  );
}
