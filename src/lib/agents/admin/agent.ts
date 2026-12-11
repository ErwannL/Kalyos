import type { z } from "zod";
import { defineAgent } from "@/lib/agents/core/agent";
import { defineTool } from "@/lib/agents/core/tool";
import type { AgentTool, Principal, ToolSpec } from "@/lib/agents/core/types";
import { adminInstructions } from "./instructions";
import { adminScriptedBrain } from "./scripted";
import { ADMIN_TOOL_SPECS } from "./tools";

/** Seuls les comptes staff (owner, editor) parlent à l'agent admin ; le principal vient toujours de la session serveur. */
export const allowStaff = (p: Principal): boolean => p.kind === "staff" && (p.role === "owner" || p.role === "editor");

export const ADMIN_TOOLS: AgentTool[] = ADMIN_TOOL_SPECS.map((s) => defineTool(s as ToolSpec<z.ZodObject>));

/** Agent Kalyos admin (cahier des charges, « Agent Kalyos admin »). Routes : `src/app/api/agent/admin/`. */
export const adminAgent = defineAgent({
  id: "admin",
  audience: "staff",
  allow: allowStaff,
  instructions: adminInstructions,
  tools: ADMIN_TOOLS,
  limits: { messagesPerHour: 60 },
  scripted: adminScriptedBrain,
});
