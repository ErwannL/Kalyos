import type { AgentTool } from "../../core/types";
import { getChangelog, getLatestRelease } from "./releases";
import { getContactInfo, listProjects, searchKnowledgeTool } from "./studio";
import { getMyPreregistrations, getMySaves } from "./player";
import { startGuidedTour } from "./tour";

export { getChangelog, getLatestRelease, getContactInfo, listProjects, getMyPreregistrations, getMySaves, startGuidedTour };
/** Outil `searchKnowledge` (nom côté modèle) ; l'export évite la confusion avec la fonction `searchKnowledge(db, …)` de la base de connaissances. */
export { searchKnowledgeTool };
export { resolveGame } from "./shared";

/** Les 8 outils de l'agent utilisateur, tous en lecture seule (aucun `confirm`). */
export const userTools: AgentTool[] = [
  getLatestRelease,
  getChangelog,
  listProjects,
  getContactInfo,
  searchKnowledgeTool,
  getMyPreregistrations,
  getMySaves,
  startGuidedTour,
];
