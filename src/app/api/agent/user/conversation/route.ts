import { userAgent } from "@/lib/agents/user/agent";
import { createAgentHandlers } from "@/lib/agents/core/route";

export const dynamic = "force-dynamic";

// Historique, nouvelle conversation et suppression du journal de la personne (docs/agents.md, section 5).
export const { GET, POST, DELETE } = createAgentHandlers(userAgent).conversation;
