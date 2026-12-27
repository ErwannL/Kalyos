import type Anthropic from "@anthropic-ai/sdk";
import type { Db } from "@/db/client";
import type { Lang } from "@/i18n/config";
import { createPendingAction } from "./actions";
import { shownSources } from "./citations";
import { errorMessage, refusalText, toolLimitText, truncatedNote } from "./messages";
import { buildSystemPrompt } from "./prompt";
import type { AgentCard, AgentEvent, ClientAction, Source } from "./protocol";
import { agentLimits } from "./quotas";
import { ESCALATION_TOOL_ROUNDS, choiceFor, chooseModel, estimateCostMicroUsd } from "./routing";
import { executeTool, toApiTool } from "./tool";
import type { AgentDefinition, ModelDriver, ModelTurn, ModelUsage, Principal, ToolSource, TurnResult } from "./types";

export interface RunAgentTurnInput {
  agent: AgentDefinition;
  principal: Principal;
  lang: Lang;
  db: Db;
  /** Texte des derniers messages de la conversation (sans résultats d'outils). */
  history: Array<{ role: "user" | "assistant"; content: string }>;
  message: string;
  /** Page d'où la question est posée (contexte du prompt). */
  path?: string;
  /** Conversation en cours : requise pour préparer une action `confirm: true` (carte de confirmation). */
  conversationId?: string;
  /** Le tour précédent a atteint la limite de tours d'outils : on commence par le modèle approfondi. */
  previousHitLimit?: boolean;
  driver: ModelDriver;
  emit: (e: AgentEvent) => void;
  now?: Date;
  signal?: AbortSignal;
}

/** Résultat d'un tour, avec l'indication de la limite de tours d'outils atteinte (le service la mémorise). */
export interface AgentTurnResult extends TurnResult {
  hitToolLimit: boolean;
}

const sourceKey = (s: Source) => `${s.url ?? ""}|${s.ref ?? ""}|${s.title}`;

const emptyUsage = (): ModelUsage => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });

/**
 * Boucle d'outils manuelle (docs/agents.md, section 6). Ne publie NI `meta` NI `done` : c'est le service.
 * Ne lève jamais : une erreur du pilote donne l'issue `error` et un événement `error` sans détail technique.
 */
export async function runAgentTurn(input: RunAgentTurnInput): Promise<AgentTurnResult> {
  const { agent, principal, lang, db, driver, emit } = input;
  const now = input.now ?? new Date();
  const limits = agentLimits(agent);
  const toolDefs = agent.tools.map(toApiTool);
  const system = buildSystemPrompt(agent, { lang, principal, now, path: input.path });

  const messages: Anthropic.MessageParam[] = [
    ...input.history.map((h): Anthropic.MessageParam => ({ role: h.role, content: h.content })),
    { role: "user", content: input.message },
  ];

  const result: AgentTurnResult = {
    text: "",
    sources: [],
    toolsCalled: [],
    cards: [],
    actions: [],
    usage: { ...emptyUsage(), costMicroUsd: 0 },
    model: "",
    outcome: "answer",
    hitToolLimit: false,
  };
  const collected = new Map<string, ToolSource>();
  let toolRounds = 0;
  let escalated = false;
  const first = chooseModel({ question: input.message, previousHitLimit: input.previousHitLimit });

  const say = (delta: string) => {
    if (!delta) return;
    result.text += delta;
    emit({ type: "text", delta });
  };

  try {
    for (;;) {
      const finalCall = toolRounds >= limits.maxToolRounds;
      if (finalCall) {
        result.hitToolLimit = true;
        // L'API exige les définitions d'outils tant que l'historique contient des tool_use : on les garde et on demande de conclure.
        const last = messages[messages.length - 1];
        if (last && Array.isArray(last.content)) {
          last.content = [...last.content, { type: "text", text: "Limite d'appels d'outils atteinte : conclus maintenant avec ce que tu as, sans appeler d'outil." }];
        }
      }
      if (!escalated && first.tier === "fast" && toolRounds >= ESCALATION_TOOL_ROUNDS) escalated = true;
      const choice = escalated ? choiceFor("deep", "tool_rounds") : first;

      // Séparateur entre le texte d'un tour d'outils et celui du suivant.
      let started = false;
      const turn: ModelTurn = await driver.streamTurn(
        {
          model: choice.model,
          system,
          tools: toolDefs,
          messages,
          maxTokens: limits.maxOutputTokens,
          effort: choice.effort,
          signal: input.signal,
        },
        (delta) => {
          if (!started) {
            started = true;
            if (result.text && !/\s$/.test(result.text) && !/^\s/.test(delta)) say("\n\n");
          }
          say(delta);
        },
      );

      result.model = turn.model;
      result.usage.inputTokens += turn.usage.inputTokens;
      result.usage.outputTokens += turn.usage.outputTokens;
      result.usage.cacheReadTokens += turn.usage.cacheReadTokens;
      result.usage.cacheWriteTokens += turn.usage.cacheWriteTokens;
      result.usage.costMicroUsd += estimateCostMicroUsd(turn.model, turn.usage);

      if (turn.stopReason === "refusal") {
        result.outcome = "refusal";
        if (!started) say(refusalText(lang));
        break;
      }
      if (turn.stopReason === "max_tokens") {
        say(truncatedNote(lang));
        break;
      }
      const uses = turn.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (turn.stopReason !== "tool_use" || uses.length === 0) break;
      if (finalCall) {
        // Le modèle a redemandé un outil malgré la consigne : on s'arrête là, avec un repli si rien n'a été dit.
        if (!result.text.trim()) say(toolLimitText(lang));
        break;
      }

      // Le contenu de l'assistant est renvoyé tel quel (blocs de réflexion compris) ; tous les résultats dans UN message user.
      messages.push({ role: "assistant", content: turn.content as Anthropic.ContentBlockParam[] });
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const use of uses) {
        emit({ type: "tool", name: use.name, state: "start" });
        toolResults.push(await runOneTool(use));
        emit({ type: "tool", name: use.name, state: "end" });
      }
      messages.push({ role: "user", content: toolResults });
      toolRounds += 1;
    }
  } catch (e) {
    result.outcome = "error";
    console.error("[agents] erreur du pilote de modèle :", e instanceof Error ? e.name : "inconnue");
    emit({ type: "error", code: "model_error", message: errorMessage("model_error", lang) });
  }

  result.sources = shownSources([...collected.values()], result.text);
  if (result.sources.length > 0) emit({ type: "sources", sources: result.sources });
  return result;

  /** Exécute un appel d'outil et en consigne les effets (sources, carte, action client, action en attente). */
  async function runOneTool(use: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> {
    result.toolsCalled.push(use.name);
    const tool = agent.tools.find((t) => t.name === use.name);
    if (!tool) {
      return { type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify({ ok: false, error: "unknown_tool" }) };
    }
    const ctx = { db, principal, lang, now, confirmed: false };
    const exec = await executeTool(tool, use.input, ctx);

    for (const s of exec.sources) {
      const k = sourceKey(s);
      const known = collected.get(k);
      // Même source rendue par deux outils : on garde la date si l'un la connaît, et la condition d'affichage si les deux en ont une.
      collected.set(k, known ? { ...known, updatedAt: known.updatedAt ?? s.updatedAt, citedBy: known.citedBy && s.citedBy } : s);
    }
    if (exec.clientAction) {
      const action: ClientAction = exec.clientAction;
      result.actions.push(action);
      emit({ type: "action", action });
    }
    if (exec.card) {
      result.cards.push(exec.card);
      emit({ type: "card", card: exec.card });
    }

    let content = exec.content;
    let isError = exec.isError;
    if (exec.pending) {
      // Outil d'action : rien n'est exécuté. On enregistre l'action et on montre la carte de confirmation à l'humain.
      try {
        if (!input.conversationId || !tool.summarize) throw new Error("action impossible sans conversation ni summarize");
        const summary = await tool.summarize(exec.pending.input, ctx);
        const created = await createPendingAction(db, { agent, tool, conversationId: input.conversationId, input: exec.pending.input, summary, now });
        const card: AgentCard = {
          type: "confirmation",
          actionId: created.id,
          title: summary.title,
          lines: summary.lines,
          expiresAt: created.expiresAt.toISOString(),
        };
        result.cards.push(card);
        emit({ type: "card", card });
      } catch (e) {
        console.error(`[agents] préparation de l'action « ${tool.name} » en échec :`, e);
        content = JSON.stringify({ ok: false, error: "tool_failed" });
        isError = true;
      }
    }
    return { type: "tool_result", tool_use_id: use.id, content, ...(isError ? { is_error: true } : {}) };
  }
}
