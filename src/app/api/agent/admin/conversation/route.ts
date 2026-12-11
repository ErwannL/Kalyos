// Agent Kalyos admin (docs/agents.md, section 5). Le contrôle staff (session serveur, 401 sans session) est fait par
// createAgentHandlers avant tout appel au modèle ; adminAgent.allow le refait.
import { createAgentHandlers } from "@/lib/agents/core/route";
import { adminAgent } from "@/lib/agents/admin/agent";

export const dynamic = "force-dynamic";

export const { GET, POST, DELETE } = createAgentHandlers(adminAgent).conversation;
