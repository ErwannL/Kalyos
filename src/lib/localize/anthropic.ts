import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { checkPlaceholders } from "./placeholders";
import { buildSystemPrompt, buildUserPrompt } from "./prompt";
import type { ConsistencyIssue } from "./series-memory/consistency";
import {
  TranslationError,
  maxTokensFor,
  planBatches,
  type RejectedItem,
  type TranslateOutput,
  type TranslateRequest,
  type Translator,
} from "./translator";

export const DEFAULT_MODEL = "claude-haiku-5-5";

/** Sous-ensemble du client officiel utilisé ici (facilite le mock dans les tests). */
export interface MessagesClient {
  messages: {
    create(params: {
      model: string;
      max_tokens: number;
      system: string;
      messages: Array<{ role: "user"; content: string }>;
    }): Promise<{
      content: Array<{ type: string; text?: string }>;
      stop_reason?: string | null;
      usage: { input_tokens: number; output_tokens: number };
    }>;
  };
}

const ResponseSchema = z.object({
  translations: z.array(z.object({ id: z.string(), text: z.string() })),
});

export interface AnthropicTranslatorOptions {
  /** Défaut : client officiel, qui lit ANTHROPIC_API_KEY (et ANTHROPIC_BASE_URL) dans l'environnement. */
  client?: MessagesClient;
  /** Défaut : LOCALIZE_MODEL, sinon `claude-haiku-5-5`. */
  model?: string;
}

export class AnthropicTranslator implements Translator {
  private readonly client: MessagesClient;
  private readonly model: string;

  constructor(options: AnthropicTranslatorOptions = {}) {
    this.model = options.model ?? (process.env.LOCALIZE_MODEL?.trim() || DEFAULT_MODEL);
    this.client = options.client ?? (new Anthropic({ maxRetries: 1, timeout: 60_000 }) as unknown as MessagesClient);
  }

  async translate(req: TranslateRequest): Promise<TranslateOutput> {
    const out: TranslateOutput = { items: [], rejected: [], warnings: [], usage: { inputTokens: 0, outputTokens: 0 } };
    for (const real of planBatches(req.items)) {
      // Identifiants courts dans le prompt (économie de tokens) ; renvoyés sous leur id d'origine.
      const batch = real.map((item, k) => ({ id: String(k + 1), source: item.source }));
      const realId = (id: string): string => real[Number(id) - 1]!.id;
      const recall = await req.memory.recall({ sourceLang: req.sourceLang, targetLang: req.targetLang, texts: batch.map((i) => i.source) });
      const system = buildSystemPrompt({ sourceLang: req.sourceLang, targetLang: req.targetLang, memory: recall });

      const res = await this.client.messages.create({
        model: this.model,
        max_tokens: maxTokensFor(batch),
        system,
        messages: [{ role: "user", content: buildUserPrompt(batch) }],
      });
      const usage = { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
      out.usage.inputTokens += usage.inputTokens;
      out.usage.outputTokens += usage.outputTokens;
      await req.onUsage?.(usage);

      if (res.stop_reason === "max_tokens") throw new TranslationError("Réponse du modèle tronquée (max_tokens atteint).");
      const text = res.content.map((b) => (b.type === "text" ? (b.text ?? "") : "")).join("");
      const translated = parseResponse(text, batch.map((i) => i.id));

      const accepted: Array<{ id: string; source: string; target: string }> = [];
      for (const item of batch) {
        const target = translated.get(item.id)!;
        const check = checkPlaceholders(item.source, target);
        if (check.ok) accepted.push({ id: item.id, source: item.source, target });
        else out.rejected.push(rejection(realId(item.id), check.missing, check.extra));
      }

      // Cohérence avec le glossaire : les termes verrouillés sont corrigés par remplacement des rendus proscrits.
      const enforced = await req.memory.enforce({ targetLang: req.targetLang, items: accepted });
      const fixed = new Map(enforced.items.map((i) => [i.id, i.target]));
      for (const a of accepted) {
        const target = fixed.get(a.id) ?? a.target;
        // Le remplacement ne doit jamais abîmer un placeholder.
        if (checkPlaceholders(a.source, target).ok) out.items.push({ id: realId(a.id), text: target });
        else out.rejected.push({ id: realId(a.id), reason: "Placeholders altérés par la correction du glossaire." });
      }
      out.warnings.push(...enforced.warnings.map((w): ConsistencyIssue => ({ ...w, itemId: realId(w.itemId) })));
    }
    return out;
  }
}

function rejection(id: string, missing: string[], extra: string[]): RejectedItem {
  const parts = [];
  if (missing.length > 0) parts.push(`manquants : ${missing.join(" ")}`);
  if (extra.length > 0) parts.push(`en trop : ${extra.join(" ")}`);
  return { id, reason: `Placeholders non préservés (${parts.join(" ; ")}).` };
}

/** JSON strict (seule une clôture ``` autour est tolérée), un élément exactement par id demandé. */
function parseResponse(text: string, ids: string[]): Map<string, string> {
  const body = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new TranslationError("Réponse du modèle invalide : JSON attendu.");
  }
  const parsed = ResponseSchema.safeParse(data);
  if (!parsed.success) throw new TranslationError("Réponse du modèle invalide : structure inattendue.");
  const map = new Map<string, string>();
  for (const t of parsed.data.translations) {
    if (!ids.includes(t.id) || map.has(t.id)) throw new TranslationError("Réponse du modèle invalide : identifiants inattendus.");
    map.set(t.id, t.text);
  }
  if (map.size !== ids.length) throw new TranslationError("Réponse du modèle incomplète : traductions manquantes.");
  return map;
}
