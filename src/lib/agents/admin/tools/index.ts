import { draftNews, unpublishContent, updateGameSheet } from "./actions";
import { getAuditLog } from "./audit";
import { getCrashReports } from "./crashes";
import { getGithubAudits } from "./github";
import { getAgentInsights } from "./insights";
import { lookupPlayer } from "./player";
import { getStats } from "./stats";

/**
 * Outils de l'agent admin (cahier des charges, section « Agent Kalyos admin »). Lecture seule, sauf les trois outils
 * d'action (`confirm: true`) qui ne s'exécutent qu'après validation humaine. Aucun outil ne supprime, ne change de droits,
 * ne touche à l'historique, ne publie ni n'exporte.
 */
export const ADMIN_TOOL_SPECS = [getAuditLog, getStats, getCrashReports, getAgentInsights, getGithubAudits, lookupPlayer, draftNews, unpublishContent, updateGameSheet] as const;

export { draftNews, getAgentInsights, getAuditLog, getGithubAudits, getCrashReports, getStats, lookupPlayer, unpublishContent, updateGameSheet };
