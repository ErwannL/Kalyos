import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { resolveAnthropicBaseUrl } from "@/lib/localize/anthropic";
import { ModelError } from "../errors";
import type { ModelDriver, ModelRequest, ModelTurn } from "../types";

/** Clé des agents : AGENT_ANTHROPIC_API_KEY, sinon la clé commune (ANTHROPIC_API_KEY / CLAUDE_API_KEY). */
export function resolveAgentApiKey(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.AGENT_ANTHROPIC_API_KEY?.trim() || env.ANTHROPIC_API_KEY?.trim() || env.CLAUDE_API_KEY?.trim() || undefined;
}

export interface AnthropicDriverOptions {
  apiKey?: string;
  /** Tests uniquement : remplace `fetch` (aucun appel réseau). */
  fetch?: typeof fetch;
}

/** Convertit une erreur du SDK en `ModelError` (classes typées, jamais de comparaison de chaînes ; jamais la clé). */
export function toModelError(e: unknown): ModelError {
  if (e instanceof ModelError) return e;
  if (e instanceof Anthropic.APIUserAbortError) return new ModelError("model_error", undefined, "Appel au modèle interrompu.");
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new ModelError("not_configured", e.status);
  }
  // 429 de l'API : c'est la clé du studio qui est limitée, pas la personne. On ne lui dit donc pas « vous avez posé trop de questions ».
  if (e instanceof Anthropic.RateLimitError) return new ModelError("model_error", e.status);
  if (e instanceof Anthropic.APIConnectionError) return new ModelError("model_error", undefined, "Connexion à l'API du modèle impossible.");
  if (e instanceof Anthropic.APIError) return new ModelError("model_error", e.status);
  return new ModelError("model_error");
}

export class AnthropicDriver implements ModelDriver {
  readonly name = "anthropic" as const;
  private readonly client: Anthropic;

  constructor(options: AnthropicDriverOptions = {}) {
    const apiKey = options.apiKey ?? resolveAgentApiKey();
    if (!apiKey) throw new ModelError("not_configured");
    // Même construction que Localize : la clé voyage en `x-api-key` (le SDK mettrait un Bearer, refusé par l'API de production).
    this.client = new Anthropic({
      baseURL: resolveAnthropicBaseUrl(),
      apiKey: null,
      authToken: null,
      defaultHeaders: { "x-api-key": apiKey, Authorization: null },
      maxRetries: 1,
      timeout: 60_000,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  }

  async streamTurn(req: ModelRequest, onText: (delta: string) => void): Promise<ModelTurn> {
    try {
      // Aucun paramètre d'échantillonnage, aucun `thinking`, aucun `tool_choice` forcé, aucun préremplissage : ces modèles répondent 400.
      const stream = this.client.messages.stream(
        {
          model: req.model,
          max_tokens: req.maxTokens,
          system: req.system.map((b) => ({
            type: "text" as const,
            text: b.text,
            ...(b.cache ? { cache_control: { type: "ephemeral" as const } } : {}),
          })),
          tools: req.tools,
          messages: req.messages,
          output_config: { effort: req.effort },
        },
        { signal: req.signal },
      );
      stream.on("text", onText);
      const message = await stream.finalMessage();
      return {
        content: message.content,
        stopReason: message.stop_reason,
        usage: {
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
        },
        model: message.model || req.model,
      };
    } catch (e) {
      throw toModelError(e);
    }
  }
}
