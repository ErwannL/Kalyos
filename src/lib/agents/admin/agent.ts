import type { z } from "zod";
import type { AgentDefinition, AgentTool, Principal, ToolSpec } from "@/lib/agents/core/types";
import { adminInstructions } from "./instructions";
import { adminScriptedBrain } from "./scripted";
import { ADMIN_TOOL_SPECS } from "./tools";

/**
 * Passage d'une `ToolSpec` typée à l'`AgentTool` attendu par la boucle : l'entrée est revalidée par zod avant `run` et
 * `summarize`. Provisoire : remplacé par `defineTool` du socle dès que son code est fusionné (docs/agents.md, section 4).
 */
function toAgentTool<S extends z.ZodObject>(spec: ToolSpec<S>): AgentTool {
  return {
    name: spec.name,
    description: spec.description,
    input: spec.input,
    access: spec.access,
    roles: spec.roles,
    confirm: spec.confirm,
    summarize: spec.summarize ? async (input, ctx) => spec.summarize!(spec.input.parse(input), ctx) : undefined,
    run: async (input, ctx) => spec.run(spec.input.parse(input), ctx),
  };
}

/** Seuls les comptes staff (owner, editor) parlent à l'agent admin ; le principal vient toujours de la session serveur. */
export const allowStaff = (p: Principal): boolean => p.kind === "staff" && (p.role === "owner" || p.role === "editor");

export const ADMIN_TOOLS: AgentTool[] = ADMIN_TOOL_SPECS.map((s) => toAgentTool(s as ToolSpec<z.ZodObject>));

/** Agent Kalyos admin (cahier des charges, « Agent Kalyos admin »). Routes : `src/app/api/agent/admin/`. */
export const adminAgent: AgentDefinition = {
  id: "admin",
  audience: "staff",
  allow: allowStaff,
  instructions: adminInstructions,
  tools: ADMIN_TOOLS,
  limits: { messagesPerHour: 60 },
  scripted: adminScriptedBrain,
};
