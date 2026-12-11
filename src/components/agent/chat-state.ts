/**
 * État pur du chat (reducer) : messages, statut, conversation. Aucun DOM, aucun réseau : testable seul.
 * Les effets (fetch, événements `window`) restent dans AgentChat, qui envoie ici les actions.
 */
import { isConfirmationCard } from "@/lib/agents/core/protocol";
import type {
  AgentCard,
  AgentErrorCode,
  AgentEvent,
  ChatMessageDTO,
  PendingActionStatus,
  Source,
  TurnOutcome,
} from "@/lib/agents/core/protocol";

export type ChatStatus = "idle" | "loading-history" | "sending" | "streaming";

/** Codes du protocole, plus `network` (échec de connexion côté client). */
export type ChatErrorCode = AgentErrorCode | "network";

export interface ChatError {
  code: ChatErrorCode;
  retryAfter?: number;
}

export interface CardEntry {
  card: AgentCard;
  /** Décision envoyée au serveur (statut et résumé renvoyés), `null` tant que l'humain n'a pas répondu. */
  decision: { status: PendingActionStatus; message?: string } | null;
  /** Requête de décision en cours. */
  busy: boolean;
}

export interface UserMessage {
  id: string;
  role: "user";
  content: string;
}

export interface AssistantMessage {
  id: string;
  role: "assistant";
  content: string;
  sources: Source[];
  cards: CardEntry[];
  feedback: 1 | -1 | null;
  /** Vrai tant que la réponse arrive. */
  streaming: boolean;
  /** Identifiant serveur connu (avis possibles) : fourni par `meta` ou par l'historique. */
  persisted: boolean;
  /** Outil en cours d'exécution (indicateur « recherche en cours »). */
  tool: string | null;
  error: ChatError | null;
  stopped: boolean;
  tourUnavailable: boolean;
  outcome: TurnOutcome | null;
}

export type ChatMessage = UserMessage | AssistantMessage;

export interface ChatState {
  messages: ChatMessage[];
  status: ChatStatus;
  conversationId: string | null;
  /** Durée de conservation annoncée par le serveur ; `null` tant qu'elle n'est pas connue. */
  retentionDays: number | null;
  historyFailed: boolean;
}

export type ChatAction =
  | { type: "history-loading" }
  | { type: "history-loaded"; conversation: { id: string; messages: ChatMessageDTO[] } | null; retentionDays: number }
  | { type: "history-failed" }
  /** Relecture de l'historique côté serveur (ouverture, changement de chemin) : le serveur est la source de vérité. */
  | { type: "history-resync"; conversation: { id: string; messages: ChatMessageDTO[] } | null; retentionDays: number }
  | { type: "send"; userId: string; assistantId: string; text: string }
  | { type: "event"; event: AgentEvent }
  /** Réponse non-flux (4xx/5xx JSON) ou échec réseau. */
  | { type: "request-error"; error: ChatError }
  | { type: "stop" }
  /** Le flux s'est terminé (avec ou sans `done`) : rien ne doit rester en cours. */
  | { type: "stream-ended" }
  | { type: "reset" }
  | { type: "feedback"; messageId: string; value: 1 | -1 | null }
  | { type: "card-busy"; messageId: string; actionId: string; busy: boolean }
  | { type: "card-decided"; messageId: string; actionId: string; status: PendingActionStatus; message?: string }
  | { type: "tour-unavailable" };

export const initialChatState: ChatState = {
  messages: [],
  status: "idle",
  conversationId: null,
  retentionDays: null,
  historyFailed: false,
};

const lastAssistant = (state: ChatState): AssistantMessage | null => {
  const last = state.messages[state.messages.length - 1];
  return last && last.role === "assistant" ? last : null;
};

/** Applique `fn` au dernier message assistant, s'il est celui en cours. */
function updateLast(state: ChatState, fn: (m: AssistantMessage) => AssistantMessage): ChatState {
  const last = lastAssistant(state);
  if (!last) return state;
  return { ...state, messages: [...state.messages.slice(0, -1), fn(last)] };
}

const finish = (m: AssistantMessage): AssistantMessage => ({ ...m, streaming: false, tool: null });

function fromDto(dto: ChatMessageDTO): ChatMessage {
  if (dto.role === "user") return { id: dto.id, role: "user", content: dto.content };
  return {
    id: dto.id,
    role: "assistant",
    content: dto.content,
    sources: dto.sources,
    cards: [],
    feedback: dto.feedback,
    streaming: false,
    persisted: true,
    tool: null,
    error: null,
    stopped: false,
    tourUnavailable: false,
    outcome: null,
  };
}

function applyEvent(state: ChatState, event: AgentEvent): ChatState {
  const last = lastAssistant(state);
  if (!last || !last.streaming) return state;
  switch (event.type) {
    case "meta":
      return {
        ...updateLast(state, (m) => ({ ...m, id: event.messageId, persisted: true })),
        conversationId: event.conversationId,
      };
    case "text":
      return { ...updateLast(state, (m) => ({ ...m, content: m.content + event.delta, tool: null })), status: "streaming" };
    case "tool":
      return updateLast(state, (m) => ({ ...m, tool: event.state === "start" ? event.name : null }));
    case "sources":
      return updateLast(state, (m) => ({ ...m, sources: event.sources }));
    case "card":
      return updateLast(state, (m) => ({ ...m, cards: [...m.cards, { card: event.card, decision: null, busy: false }] }));
    case "action":
      return state; // effet de bord (événement `window`) géré par AgentChat
    case "error":
      return {
        ...updateLast(state, (m) => ({ ...finish(m), error: { code: event.code, retryAfter: event.retryAfter } })),
        status: "idle",
      };
    case "done":
      return { ...updateLast(state, (m) => ({ ...finish(m), outcome: event.outcome })), status: "idle" };
  }
}

/** Le panneau affiche une conversation (messages ou identifiant connu). */
export const hasConversation = (state: ChatState): boolean => state.messages.length > 0 || state.conversationId !== null;

/**
 * Faut-il remplacer l'état affiché par celui du serveur ? Seulement au repos (aucun envoi, aucun chargement), quand le
 * panneau contient une conversation et que celle du serveur n'est pas la même (vide comprise). Un panneau vide (« Nouvelle
 * conversation ») n'est jamais rempli par une relecture : rien n'est ramené de l'ancienne conversation.
 */
export function shouldResync(state: ChatState, serverConversationId: string | null): boolean {
  return state.status === "idle" && hasConversation(state) && state.conversationId !== serverConversationId;
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "history-loading":
      return { ...state, status: "loading-history", historyFailed: false };
    case "history-loaded":
      // Une question déjà envoyée pendant le chargement l'emporte sur l'historique.
      if (state.status !== "loading-history") return { ...state, retentionDays: action.retentionDays };
      return {
        ...state,
        status: "idle",
        retentionDays: action.retentionDays,
        conversationId: action.conversation?.id ?? null,
        messages: action.conversation ? action.conversation.messages.map(fromDto) : [],
      };
    case "history-resync":
      if (!shouldResync(state, action.conversation?.id ?? null)) return { ...state, retentionDays: action.retentionDays };
      return {
        ...initialChatState,
        retentionDays: action.retentionDays,
        conversationId: action.conversation?.id ?? null,
        messages: action.conversation ? action.conversation.messages.map(fromDto) : [],
      };
    case "history-failed":
      return state.status === "loading-history" ? { ...state, status: "idle", historyFailed: true } : state;
    case "send": {
      const user: UserMessage = { id: action.userId, role: "user", content: action.text };
      const assistant: AssistantMessage = {
        id: action.assistantId,
        role: "assistant",
        content: "",
        sources: [],
        cards: [],
        feedback: null,
        streaming: true,
        persisted: false,
        tool: null,
        error: null,
        stopped: false,
        tourUnavailable: false,
        outcome: null,
      };
      return { ...state, status: "sending", historyFailed: false, messages: [...state.messages, user, assistant] };
    }
    case "event":
      return applyEvent(state, action.event);
    case "request-error":
      return { ...updateLast(state, (m) => ({ ...finish(m), error: action.error })), status: "idle" };
    case "stop":
      // Le texte déjà reçu reste affiché.
      return { ...updateLast(state, (m) => (m.streaming ? { ...finish(m), stopped: true } : m)), status: "idle" };
    case "stream-ended":
      return { ...updateLast(state, (m) => (m.streaming ? finish(m) : m)), status: "idle" };
    case "reset":
      return { ...initialChatState, retentionDays: state.retentionDays };
    case "feedback":
      return {
        ...state,
        messages: state.messages.map((m) => (m.role === "assistant" && m.id === action.messageId ? { ...m, feedback: action.value } : m)),
      };
    case "card-busy":
    case "card-decided":
      return {
        ...state,
        messages: state.messages.map((m) => {
          if (m.role !== "assistant" || m.id !== action.messageId) return m;
          return {
            ...m,
            cards: m.cards.map((c) => {
              if (!isConfirmationCard(c.card) || c.card.actionId !== action.actionId) return c;
              return action.type === "card-busy"
                ? { ...c, busy: action.busy }
                : { ...c, busy: false, decision: { status: action.status, message: action.message } };
            }),
          };
        }),
      };
    case "tour-unavailable":
      return updateLast(state, (m) => ({ ...m, tourUnavailable: true }));
  }
}

/** Le chat est occupé : une question part ou une réponse arrive. */
export const isBusy = (state: ChatState): boolean => state.status === "sending" || state.status === "streaming";

/** Texte brut d'un Markdown (annonce vocale) : retire la mise en forme courante. */
export function toPlainText(markdown: string): string {
  return markdown
    .replace(/```[^\n]*\n?/g, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^ {0,3}(#{1,6}|>|[-*+]|\d+\.)[ \t]+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}
