import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AgentCard, ClientAction } from "./protocol";
import type { AgentTool, ToolContext, ToolSource, ToolSpec } from "./types";
import { envelope, errorEnvelope } from "./untrusted";

/** Déclare un outil. Le schéma `input` sert à l'API (JSON Schema) et à la validation avant chaque `run`. */
export function defineTool<S extends z.ZodObject>(spec: ToolSpec<S>): AgentTool {
  if (spec.confirm && !spec.summarize) throw new Error(`Outil « ${spec.name} » : confirm: true exige summarize.`);
  // Effacement du type d'entrée : `executeTool` valide toujours `input` avant d'appeler `run`.
  return spec as unknown as AgentTool;
}

/** Définition d'outil au format de l'API Messages. */
export function toApiTool(tool: AgentTool): Anthropic.Tool {
  const schema = z.toJSONSchema(tool.input, { target: "draft-7", io: "input" }) as Record<string, unknown>;
  delete schema.$schema;
  return { name: tool.name, description: tool.description, input_schema: { ...schema, type: "object" } as Anthropic.Tool.InputSchema };
}

export type ToolErrorCode = "login_required" | "forbidden" | "invalid_input" | "tool_failed" | "unknown_tool";

export interface ToolExecution {
  /** Succès de l'outil (faux : refus d'accès, entrée invalide, exception). Une action en attente est un succès. */
  ok: boolean;
  /** Texte du `tool_result` renvoyé au modèle (JSON : enveloppe ou erreur). */
  content: string;
  isError: boolean;
  error?: ToolErrorCode;
  /** Données brutes de l'outil (jamais renvoyées au client tel quel). */
  data?: unknown;
  sources: ToolSource[];
  clientAction?: ClientAction;
  card?: AgentCard;
  /** Outil `confirm: true` non confirmé : `run` n'a PAS été appelé ; la boucle doit créer l'action en attente. */
  pending?: { input: unknown };
}

const fail = (error: ToolErrorCode): ToolExecution => ({ ok: false, error, isError: true, content: errorEnvelope(error), sources: [] });

/** Contrôle d'accès d'un outil pour un principal. */
export function checkAccess(tool: AgentTool, principal: ToolContext["principal"]): ToolErrorCode | null {
  switch (tool.access) {
    case "public":
      return null;
    case "player":
      return principal.kind === "player" ? null : "login_required";
    case "staff":
      if (principal.kind !== "staff") return "forbidden";
      return tool.roles && !tool.roles.includes(principal.role) ? "forbidden" : null;
  }
}

/**
 * Exécution contrôlée d'un outil, dans l'ordre : accès, validation zod, garde de confirmation, `run` protégé.
 * Ne lève jamais d'exception : tout échec devient un résultat structuré pour le modèle.
 */
export async function executeTool(tool: AgentTool, rawInput: unknown, ctx: ToolContext): Promise<ToolExecution> {
  const denied = checkAccess(tool, ctx.principal);
  if (denied) return fail(denied);

  const parsed = tool.input.safeParse(rawInput ?? {});
  if (!parsed.success) return fail("invalid_input");

  // Un outil d'action ne s'exécute jamais sans le clic humain (ctx.confirmed posé par actions.ts uniquement).
  if (tool.confirm && !ctx.confirmed) {
    return {
      ok: true,
      isError: false,
      content: JSON.stringify({ ok: true, status: "pending_confirmation" }),
      sources: [],
      pending: { input: parsed.data },
    };
  }

  try {
    const result = await tool.run(parsed.data, ctx);
    return {
      ok: true,
      isError: false,
      content: envelope(result.data),
      data: result.data,
      sources: result.sources ?? [],
      clientAction: result.clientAction,
      card: result.card,
    };
  } catch (e) {
    // Le détail reste dans les journaux du serveur : le modèle (et donc le visiteur) ne reçoit qu'un code.
    console.error(`[agents] outil « ${tool.name} » en échec :`, e);
    return fail("tool_failed");
  }
}
