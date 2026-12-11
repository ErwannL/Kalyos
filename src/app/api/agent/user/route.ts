import { userAgent } from "@/lib/agents/user/agent";
import { createAgentHandlers } from "@/lib/agents/core/route";

export const dynamic = "force-dynamic";

// Chat de l'assistant du site : flux SSE (docs/agents.md, section 7).
export const { POST } = createAgentHandlers(userAgent).chat;
