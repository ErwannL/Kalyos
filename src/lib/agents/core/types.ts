/**
 * Types du socle commun des agents (docs/agents.md). Aucun comportement ici : c'est le contrat que suivent les outils,
 * les agents, la boucle et les pilotes de modèle.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import type { Db } from "@/db/client";
import type { Role } from "@/db/schema";
import type { Lang } from "@/i18n/config";
import type { AgentCard, ClientAction, Source, TurnOutcome } from "./protocol";

// ---------------------------------------------------------------------------
// Principal : qui parle. Toujours résolu depuis la session serveur, jamais depuis la conversation.
// ---------------------------------------------------------------------------

export type Principal =
  | { kind: "visitor"; /** Identifiant anonyme du cookie httpOnly `kalyos_agent`. */ visitorId: string }
  | { kind: "player"; playerId: string; displayName: string }
  | { kind: "staff"; userId: string; role: Role; name: string };

export type AgentAudience = "public" | "staff";

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------

export type ToolAccess = "public" | "player" | "staff";

export interface ToolContext {
  db: Db;
  principal: Principal;
  lang: Lang;
  now: Date;
  /** Vrai uniquement quand un humain vient de valider la carte de confirmation de cet appel (outils `confirm: true`). */
  confirmed: boolean;
}

/**
 * Source rendue par un outil. `citedBy` : la source n'est affichée que si la réponse contient l'un de ces textes (un outil qui rend
 * toute la liste des jeux n'a pas à les citer tous quand la réponse parle d'un seul). Retiré avant l'envoi au client.
 */
export type ToolSource = Source & { citedBy?: readonly string[] };

export interface ToolResult {
  /** JSON court renvoyé au modèle. Jamais de secret, jamais de donnée d'un tiers, jamais de ligne de base entière. */
  data: unknown;
  sources?: ToolSource[];
  clientAction?: ClientAction;
  card?: AgentCard;
}

/** Texte de la carte de confirmation d'un outil d'action. */
export interface ActionSummary {
  title: string;
  lines: string[];
}

/** Définition typée d'un outil, telle qu'on l'écrit (voir `defineTool` dans tool.ts). */
export interface ToolSpec<Schema extends z.ZodObject> {
  /** Nom vu par le modèle, en camelCase (celui du cahier des charges). */
  name: string;
  description: string;
  input: Schema;
  access: ToolAccess;
  /** Pour `access: "staff"` : rôles admis (tous par défaut). */
  roles?: readonly Role[];
  /** Outil d'action : jamais exécuté par la boucle, toujours soumis à une carte de confirmation. */
  confirm?: boolean;
  /** Obligatoire si `confirm` : ce que l'humain lit avant de valider. */
  summarize?: (input: z.infer<Schema>, ctx: ToolContext) => ActionSummary | Promise<ActionSummary>;
  run: (input: z.infer<Schema>, ctx: ToolContext) => Promise<ToolResult>;
}

/** Forme effacée d'un outil, manipulée par la boucle : l'entrée est validée par `input` avant tout appel à `run`. */
export interface AgentTool {
  name: string;
  description: string;
  input: z.ZodObject;
  access: ToolAccess;
  roles?: readonly Role[];
  confirm?: boolean;
  summarize?: (input: unknown, ctx: ToolContext) => ActionSummary | Promise<ActionSummary>;
  run: (input: unknown, ctx: ToolContext) => Promise<ToolResult>;
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export interface AgentLimits {
  messagesPerHour: number;
  dailyCostCapUsd: number;
  maxToolRounds: number;
  maxOutputTokens: number;
}

export interface AgentDefinition {
  /** Clé du journal, des quotas et des routes : « user », « admin ». */
  id: string;
  audience: AgentAudience;
  /** Contrôle supplémentaire après la résolution du principal (rôle, etc.). */
  allow?: (principal: Principal) => boolean;
  /** Consignes propres à l'agent, ajoutées aux règles communes du prompt système. */
  instructions: (ctx: { lang: Lang; principal: Principal }) => string;
  tools: AgentTool[];
  limits?: Partial<AgentLimits>;
  /** Comportement du modèle factice pour cet agent (tests, e2e, démo). */
  scripted?: ScriptedBrain;
  /**
   * Mise en ligne explicite : nom d'une variable d'environnement qui doit valoir « 1 » pour que l'agent appelle le VRAI modèle.
   * Une clé d'API seule ne suffit alors pas (elle peut exister pour autre chose, comme Localize). Sans effet sur le modèle factice.
   */
  enableEnv?: string;
}

// ---------------------------------------------------------------------------
// Pilotes de modèle
// ---------------------------------------------------------------------------

export type ModelEffort = "low" | "medium" | "high";

export interface ModelRequest {
  model: string;
  /** Blocs système dans l'ordre ; `cache: true` pose un point de cache après le bloc (préfixe stable). */
  system: Array<{ text: string; cache?: boolean }>;
  tools: Anthropic.Tool[];
  messages: Anthropic.MessageParam[];
  maxTokens: number;
  effort: ModelEffort;
  signal?: AbortSignal;
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface ModelTurn {
  /** Contenu de l'assistant, à renvoyer tel quel au tour suivant (blocs de réflexion compris). */
  content: Anthropic.ContentBlock[];
  stopReason: Anthropic.Message["stop_reason"];
  usage: ModelUsage;
  model: string;
}

export interface ModelDriver {
  readonly name: "anthropic" | "scripted";
  /** Un appel au modèle. `onText` reçoit le texte au fil de l'eau. */
  streamTurn(req: ModelRequest, onText: (delta: string) => void): Promise<ModelTurn>;
}

// ---------------------------------------------------------------------------
// Modèle factice (tests, e2e, démo) : un « cerveau » à règles par agent.
// ---------------------------------------------------------------------------

export interface ScriptedInput {
  lang: Lang;
  principal: Principal;
  /** Dernière question de l'utilisateur. */
  question: string;
  /** Résultats d'outils déjà obtenus dans ce tour, dans l'ordre des appels (`output` = enveloppe JSON décodée). */
  results: Array<{ name: string; input: unknown; output: unknown }>;
  /** Numéro d'appel au modèle dans ce tour, à partir de 0. */
  round: number;
  /** Noms des outils proposés. */
  tools: string[];
}

/** Ce que « dit » le modèle factice à un appel : du texte, des appels d'outils, ou les deux. Sans `call`, le tour se termine. */
export interface ScriptedStep {
  say?: string;
  call?: Array<{ name: string; input: Record<string, unknown> }>;
}

export type ScriptedBrain = (input: ScriptedInput) => ScriptedStep;

// ---------------------------------------------------------------------------
// Résultat d'un tour de conversation (`runAgentTurn`)
// ---------------------------------------------------------------------------

export interface TurnResult {
  text: string;
  sources: Source[];
  toolsCalled: string[];
  cards: AgentCard[];
  actions: ClientAction[];
  usage: ModelUsage & { costMicroUsd: number };
  /** Dernier modèle utilisé dans le tour. */
  model: string;
  outcome: TurnOutcome;
}
