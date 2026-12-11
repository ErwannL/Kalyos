import { userAgent } from "@/lib/agents/user/agent";
import { createAgentHandlers } from "@/lib/agents/core/route";

export const dynamic = "force-dynamic";

// Décision sur une carte de confirmation. L'agent utilisateur n'a aucun outil d'action : toute action en attente est inconnue (404).
export const { POST } = createAgentHandlers(userAgent).action;
