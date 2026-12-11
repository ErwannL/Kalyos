import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "@/db/client";
import { isLang, type Lang } from "@/i18n/config";
import { decidePendingAction } from "./actions";
import {
  appendMessage,
  deleteAllConversations,
  deleteConversation as deleteConversationRow,
  lastAnswerHitLimit,
  latestConversation,
  loadHistory,
  openConversation,
  setFeedback,
} from "./journal";
import { errorMessage } from "./messages";
import {
  MAX_MESSAGE_LENGTH,
  type ActionDecisionResponse,
  type AgentErrorCode,
  type AgentEvent,
  type ConversationResponse,
  type TurnOutcome,
} from "./protocol";
import { checkDailyCap, checkRateLimit, recordUsage, retentionDays } from "./quotas";
import { principalKey } from "./principal-key";
import { runAgentTurn } from "./loop";
import { encodeEvent } from "./sse";
import { hitRateLimit } from "@/lib/platform/rate-limit";
import type { AgentDefinition, ModelDriver, Principal } from "./types";

/** Pilote fourni à la demande (la langue et le principal sont connus après validation) ; `null` : agents non configurés. */
export type DriverSource = ModelDriver | null | ((ctx: { lang: Lang; principal: Principal }) => ModelDriver | null);

export interface ServiceDeps {
  db: Db;
  /** Principal résolu par la route (cookies) ; `null` : personne (agent staff sans session, visiteur sans cookie). */
  principal: Principal | null;
  ip: string | null;
  /** Résultat du contrôle d'origine (CSRF) fait par la route. */
  sameOrigin: boolean;
  driver: DriverSource;
  now?: Date;
}

export interface ServiceError {
  kind: "error";
  status: 400 | 401 | 403 | 404 | 429 | 503;
  body: { error: { code: AgentErrorCode; message: string; retryAfter?: number } };
}
export type ChatResult = ServiceError | { kind: "stream"; stream: ReadableStream<Uint8Array> };
export type JsonResult<T> = ServiceError | { kind: "json"; status: 200; body: T };
export type EmptyResult = ServiceError | { kind: "empty"; status: 204 };

const err = (status: ServiceError["status"], code: AgentErrorCode, lang: Lang = "fr", retryAfter?: number): ServiceError => ({
  kind: "error",
  status,
  body: { error: { code, message: errorMessage(code, lang), ...(retryAfter ? { retryAfter } : {}) } },
});

const chatBody = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  lang: z.enum(["fr", "en"]),
  conversationId: z.string().min(1).max(64).optional(),
  path: z.string().max(200).optional(),
});

/** Langue annoncée dans un corps pas encore validé (pour localiser les messages d'erreur), français par défaut. */
const peekLang = (raw: unknown): Lang => {
  const l = raw && typeof raw === "object" ? (raw as { lang?: unknown }).lang : undefined;
  return isLang(l) ? l : "fr";
};

/** Vérifications communes dans l'ordre de la section 5 : origine (si écriture), principal, `agent.allow`. */
function gate(deps: ServiceDeps, agent: AgentDefinition, opts: { write: boolean; lang?: Lang }): ServiceError | Principal {
  const lang = opts.lang ?? "fr";
  if (opts.write && !deps.sameOrigin) return err(403, "unauthorized", lang);
  if (!deps.principal) return err(401, "unauthorized", lang);
  if (agent.allow && !agent.allow(deps.principal)) return err(403, "unauthorized", lang);
  return deps.principal;
}

const isError = (x: ServiceError | Principal): x is ServiceError => "kind" in x && x.kind === "error";

/**
 * `POST /api/agent/<id>` : ordre des contrôles = origine (403), corps (400), principal (401), `allow` (403), configuration
 * (503), limite horaire (429), plafond quotidien (429). Le message de l'utilisateur est journalisé AVANT l'appel au modèle ;
 * la réponse et l'usage le sont dans un `finally`, même si le client coupe le flux.
 */
export async function chat(deps: ServiceDeps, agent: AgentDefinition, rawBody: unknown): Promise<ChatResult> {
  const now = deps.now ?? new Date();
  const earlyLang = peekLang(rawBody);
  if (!deps.sameOrigin) return err(403, "unauthorized", earlyLang);
  const parsed = chatBody.safeParse(rawBody);
  if (!parsed.success) return err(400, "invalid", earlyLang);
  const body = parsed.data;
  const lang = body.lang;
  const principal = gate(deps, agent, { write: false, lang });
  if (isError(principal)) return principal;

  const driver = typeof deps.driver === "function" ? deps.driver({ lang, principal }) : deps.driver;
  if (!driver) return err(503, "not_configured", lang);

  const rate = await checkRateLimit(deps.db, agent, principal, deps.ip, now);
  if (!rate.ok) return err(429, "rate_limited", lang, rate.retryAfter);
  const cap = await checkDailyCap(deps.db, agent, now);
  if (!cap.ok) return err(429, "quota_daily", lang);

  const { db } = deps;
  const { conversationId } = await openConversation(db, agent, principal, lang, body.conversationId, now);
  const history = await loadHistory(db, conversationId);
  const previousHitLimit = await lastAnswerHitLimit(db, conversationId);
  await appendMessage(db, { conversationId, role: "user", content: body.message, now });
  const assistantId = randomUUID();
  const abort = new AbortController();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (e: AgentEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encodeEvent(e));
        } catch {
          closed = true; // le client est parti : on continue le travail pour journaliser
        }
      };
      let turn: Awaited<ReturnType<typeof runAgentTurn>> | null = null;
      let outcome: TurnOutcome = "error";
      try {
        send({ type: "meta", conversationId, messageId: assistantId });
        turn = await runAgentTurn({
          agent,
          principal,
          lang,
          db,
          history,
          message: body.message,
          path: body.path,
          conversationId,
          previousHitLimit,
          driver,
          emit: send,
          now,
          signal: abort.signal,
        });
        outcome = turn.outcome;
      } catch (e) {
        console.error("[agents] tour interrompu :", e);
        send({ type: "error", code: "model_error", message: errorMessage("model_error", lang) });
      } finally {
        try {
          const u = turn?.usage;
          await appendMessage(db, {
            id: assistantId,
            conversationId,
            role: "assistant",
            content: turn?.text ?? "",
            sources: turn?.sources,
            tools: turn?.toolsCalled,
            model: turn?.model || null,
            inputTokens: u ? u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens : 0,
            outputTokens: u?.outputTokens ?? 0,
            costMicroUsd: u?.costMicroUsd ?? 0,
            outcome: turn?.hitToolLimit && outcome === "answer" ? "limit" : outcome,
            now,
          });
          await recordUsage(
            db,
            agent.id,
            { inputTokens: u ? u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens : 0, outputTokens: u?.outputTokens ?? 0, costMicroUsd: u?.costMicroUsd ?? 0 },
            now,
          );
        } catch (e) {
          console.error("[agents] journalisation en échec :", e);
        }
        send({ type: "done", outcome });
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // déjà fermé
          }
        }
      }
    },
    cancel() {
      // Le client a coupé : on interrompt l'appel au modèle ; le `finally` ci-dessus journalise ce qui a été produit.
      abort.abort();
    },
  });
  return { kind: "stream", stream };
}

/** `GET /conversation` : la plus récente du principal. Un visiteur sans cookie (agent public) n'a pas de conversation. */
export async function getConversation(deps: ServiceDeps, agent: AgentDefinition): Promise<JsonResult<ConversationResponse>> {
  if (!deps.principal && agent.audience === "public") {
    return { kind: "json", status: 200, body: { conversation: null, retentionDays: retentionDays() } };
  }
  const principal = gate(deps, agent, { write: false });
  if (isError(principal)) return principal;
  const conversation = await latestConversation(deps.db, agent, principal);
  return { kind: "json", status: 200, body: { conversation, retentionDays: retentionDays() } };
}

const NEW_CONVERSATIONS_PER_HOUR = 30;

/** `POST /conversation` : nouvelle conversation (ouvre une ligne vide, rafraîchit la purge de rétention). */
export async function newConversation(deps: ServiceDeps, agent: AgentDefinition, lang: Lang = "fr"): Promise<JsonResult<{ conversationId: string }>> {
  const principal = gate(deps, agent, { write: true, lang });
  if (isError(principal)) return principal;
  const now = deps.now ?? new Date();
  const wait = await hitRateLimit(deps.db, `agent:${agent.id}:new:${principalKey(principal)}`, NEW_CONVERSATIONS_PER_HOUR, 60 * 60 * 1000, now);
  if (wait > 0) return err(429, "rate_limited", lang, wait);
  const { conversationId } = await openConversation(deps.db, agent, principal, lang, undefined, now);
  return { kind: "json", status: 200, body: { conversationId } };
}

/** `DELETE /conversation?id=…` ou `?all=1` : suppression du journal du principal (jamais celui d'un autre). */
export async function deleteConversation(
  deps: ServiceDeps,
  agent: AgentDefinition,
  q: { id?: string | null; all?: boolean },
): Promise<EmptyResult> {
  if (!deps.sameOrigin) return err(403, "unauthorized");
  if (!deps.principal && agent.audience === "public") return { kind: "empty", status: 204 };
  const principal = gate(deps, agent, { write: true });
  if (isError(principal)) return principal;
  if (q.all) await deleteAllConversations(deps.db, agent, principal);
  else if (q.id) await deleteConversationRow(deps.db, agent, principal, q.id);
  else return err(400, "invalid");
  return { kind: "empty", status: 204 };
}

const feedbackBody = z.object({ messageId: z.string().min(1).max(64), value: z.union([z.literal(1), z.literal(-1)]) });

/** `POST /feedback` : avis sur un message assistant du principal. 404 sinon. */
export async function feedback(deps: ServiceDeps, agent: AgentDefinition, rawBody: unknown): Promise<EmptyResult> {
  const lang = peekLang(rawBody);
  if (!deps.sameOrigin) return err(403, "unauthorized", lang);
  const parsed = feedbackBody.safeParse(rawBody);
  if (!parsed.success) return err(400, "invalid", lang);
  const principal = gate(deps, agent, { write: true, lang });
  if (isError(principal)) return principal;
  const ok = await setFeedback(deps.db, agent, principal, parsed.data.messageId, parsed.data.value);
  return ok ? { kind: "empty", status: 204 } : err(404, "invalid", lang);
}

const decisionBody = z.object({ decision: z.enum(["confirm", "cancel"]) });

/** `POST /actions/<id>` : clic humain sur une carte de confirmation. */
export async function decideAction(
  deps: ServiceDeps,
  agent: AgentDefinition,
  actionId: string,
  rawBody: unknown,
): Promise<JsonResult<ActionDecisionResponse>> {
  const lang = peekLang(rawBody);
  if (!deps.sameOrigin) return err(403, "unauthorized", lang);
  const parsed = decisionBody.safeParse(rawBody);
  if (!parsed.success || !actionId || actionId.length > 64) return err(400, "invalid", lang);
  const principal = gate(deps, agent, { write: true, lang });
  if (isError(principal)) return principal;
  const res = await decidePendingAction(deps.db, { agent, principal, actionId, decision: parsed.data.decision, lang, now: deps.now });
  if (!res.ok) return res.error === "forbidden" ? err(403, "unauthorized", lang) : err(404, "invalid", lang);
  return { kind: "json", status: 200, body: { status: res.status, ...(res.message ? { message: res.message } : {}) } };
}
