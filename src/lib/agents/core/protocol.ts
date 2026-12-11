/**
 * Protocole entre les routes d'agent et l'interface de chat (docs/agents.md, sections 5 et 7).
 * Fichier pur : aucun import serveur, il est partagé par les route handlers et par les composants clients.
 */

/** Source d'une réponse : fournie par un outil, affichée en lien sous le message. */
export interface Source {
  /** Nature de la source : « page », « release », « game », « faq », « account », « audit », « stat »… */
  kind: string;
  title: string;
  /** Chemin interne (« /confidentialite ») ou URL absolue https ; `null` si la source n'a pas de page publique. */
  url: string | null;
  /** Référence précise : tag de release, identifiant d'entrée de journal, ancre. */
  ref?: string;
  /** Date ISO de dernière mise à jour de la source, si elle est connue. */
  updatedAt?: string;
}

/** Action d'interface demandée par un outil. Liste fermée : le client n'exécute rien d'autre. */
export type ClientAction = { type: "start_tour"; tour: "user" | "admin" };

/** Carte de confirmation d'une action préparée par l'agent (section 9) : rien n'est exécuté sans clic humain. */
export interface ConfirmationCard {
  type: "confirmation";
  actionId: string;
  title: string;
  lines: string[];
  /** Date ISO d'expiration de l'action en attente. */
  expiresAt: string;
}

/** Carte propre à un agent (par exemple `chart` pour l'agent admin). Le client ignore un type qu'il ne connaît pas. */
export interface ExtensionCard {
  type: string;
  [key: string]: unknown;
}

export type AgentCard = ConfirmationCard | ExtensionCard;

export const isConfirmationCard = (card: AgentCard): card is ConfirmationCard =>
  card.type === "confirmation" && typeof (card as ConfirmationCard).actionId === "string";

export type AgentErrorCode = "invalid" | "unauthorized" | "rate_limited" | "quota_daily" | "not_configured" | "model_error";

/** Issue d'un tour : réponse normale, refus, erreur technique ou quota atteint. */
export type TurnOutcome = "answer" | "refusal" | "error" | "quota";

/** Événements du flux `text/event-stream` (un objet JSON par ligne `data:`). */
export type AgentEvent =
  | { type: "meta"; conversationId: string; messageId: string }
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; state: "start" | "end" }
  | { type: "sources"; sources: Source[] }
  | { type: "card"; card: AgentCard }
  | { type: "action"; action: ClientAction }
  | { type: "error"; code: AgentErrorCode; message: string; retryAfter?: number }
  | { type: "done"; outcome: TurnOutcome };

/** Corps de `POST /api/agent/<id>`. */
export interface ChatRequest {
  message: string;
  lang: "fr" | "en";
  /** Conversation à poursuivre ; absente ou inconnue : une nouvelle conversation est créée. */
  conversationId?: string;
  /** Chemin de la page d'où la question est posée (sans préfixe de langue), pour le contexte. */
  path?: string;
}

export const MAX_MESSAGE_LENGTH = 2000;

export interface ChatMessageDTO {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  feedback: 1 | -1 | null;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  messages: ChatMessageDTO[];
}

/** Réponse de `GET /api/agent/<id>/conversation`. */
export interface ConversationResponse {
  conversation: ConversationDTO | null;
  retentionDays: number;
}

/** Corps de `POST /api/agent/<id>/feedback`. */
export interface FeedbackRequest {
  messageId: string;
  value: 1 | -1;
}

/** Corps et réponse de `POST /api/agent/<id>/actions/<actionId>`. */
export interface ActionDecisionRequest {
  decision: "confirm" | "cancel";
}
export type PendingActionStatus = "pending" | "confirmed" | "cancelled" | "failed" | "expired";
export interface ActionDecisionResponse {
  status: PendingActionStatus;
  /** Résumé court du résultat, affichable (jamais de donnée brute). */
  message?: string;
}

/** Événements `window` partagés avec la visite guidée (chapitre 3), voir docs/agents.md section 8. */
export const ASSISTANT_EVENT = "kalyos:assistant";
export const TOUR_EVENT = "kalyos:tour";
export interface AssistantEventDetail {
  action: "open";
  /** Question préremplie dans le champ, jamais envoyée automatiquement. */
  question?: string;
}
export interface TourEventDetail {
  action: "start";
  tour: "user" | "admin";
}
