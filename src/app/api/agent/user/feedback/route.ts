import { userAgent } from "@/lib/agents/user/agent";
import { createAgentHandlers } from "@/lib/agents/core/route";

export const dynamic = "force-dynamic";

// Avis « utile / pas utile » sur une réponse de l'assistant.
export const { POST } = createAgentHandlers(userAgent).feedback;
