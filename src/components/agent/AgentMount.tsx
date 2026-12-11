"use client";

import dynamic from "next/dynamic";
import { agentEn } from "@/i18n/agent-en";
import { agentFr } from "@/i18n/agent-fr";
import type { Lang } from "@/i18n/config";

/**
 * Le code du widget est dans son propre lot, chargé seulement quand ce composant est rendu. Un import statique de
 * AgentWidget dans le layout l'ajouterait aux scripts de TOUTES les pages, même quand l'assistant est désactivé
 * (le layout n'est pas capable de ne pas embarquer un composant client importé en dur). Rendu côté serveur : le bouton
 * est dans le HTML de la page.
 */
const AgentWidget = dynamic(() => import("./AgentWidget"));

/**
 * Point de montage du widget dans le layout (composant serveur). Le dictionnaire `agent.*` contient des fonctions
 * (`info.text(days)`), qu'un composant serveur ne peut pas passer en prop à un composant client : le montage reçoit donc
 * seulement la langue et importe lui-même le dictionnaire (deux petits fichiers, propres à l'assistant).
 */
export default function AgentMount({ lang }: { lang: Lang }) {
  return <AgentWidget lang={lang} texts={lang === "en" ? agentEn : agentFr} endpoint="/api/agent/user" />;
}
