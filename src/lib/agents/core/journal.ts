import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lt, notInArray, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agentConversations, agentMessages, agentPendingActions } from "@/db/schema";
import type { Lang } from "@/i18n/config";
import type { ChatMessageDTO, ConversationDTO, Source, TurnOutcome } from "./protocol";
import { retentionDays } from "./quotas";
import type { AgentDefinition, Principal } from "./types";

type AgentRef = Pick<AgentDefinition, "id">;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Condition « cette conversation appartient à ce principal » : TOUTE lecture ou écriture du journal passe par elle. */
function ownerCondition(principal: Principal): SQL {
  switch (principal.kind) {
    case "player":
      return eq(agentConversations.playerId, principal.playerId);
    case "staff":
      return eq(agentConversations.userId, principal.userId);
    case "visitor":
      return eq(agentConversations.visitorId, principal.visitorId);
  }
}

/** Colonnes propriétaire à l'insertion : exactement une renseignée. */
function ownerColumns(principal: Principal) {
  switch (principal.kind) {
    case "player":
      return { playerId: principal.playerId };
    case "staff":
      return { userId: principal.userId };
    case "visitor":
      return { visitorId: principal.visitorId };
  }
}

const mine = (agent: AgentRef, principal: Principal) => and(eq(agentConversations.agent, agent.id), ownerCondition(principal));

/** Identifiants des conversations d'un principal pour un agent (sous-requête). */
const myConversationIds = (db: Db, agent: AgentRef, principal: Principal) =>
  db.select({ id: agentConversations.id }).from(agentConversations).where(mine(agent, principal));

export interface OpenedConversation {
  conversationId: string;
  /** Faux si une conversation existante du principal a été reprise. */
  created: boolean;
}

/**
 * Reprend la conversation `conversationId` seulement si elle appartient à ce principal ET à cet agent ; sinon en crée une.
 * Une création purge au passage les conversations plus vieilles que la rétention.
 */
export async function openConversation(
  db: Db,
  agent: AgentRef,
  principal: Principal,
  lang: Lang,
  conversationId?: string,
  now = new Date(),
): Promise<OpenedConversation> {
  if (conversationId) {
    const [row] = await db
      .select({ id: agentConversations.id })
      .from(agentConversations)
      .where(and(eq(agentConversations.id, conversationId), mine(agent, principal)))
      .limit(1);
    if (row) return { conversationId: row.id, created: false };
  }
  await purgeExpiredConversations(db, now);
  const id = randomUUID();
  await db.insert(agentConversations).values({ id, agent: agent.id, ...ownerColumns(principal), lang, createdAt: now, updatedAt: now });
  return { conversationId: id, created: true };
}

export interface NewMessage {
  /** Identifiant imposé (l'événement `meta` l'annonce avant l'écriture). */
  id?: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  tools?: string[];
  model?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  costMicroUsd?: number;
  outcome?: TurnOutcome | "limit" | null;
  now?: Date;
}

/** Ajoute un message à une conversation (le propriétaire a déjà été vérifié par `openConversation`) et la remonte en tête. */
export async function appendMessage(db: Db, m: NewMessage): Promise<string> {
  const id = m.id ?? randomUUID();
  const now = m.now ?? new Date();
  await db.insert(agentMessages).values({
    id,
    conversationId: m.conversationId,
    role: m.role,
    content: m.content,
    sources: JSON.stringify(m.sources ?? []),
    tools: JSON.stringify(m.tools ?? []),
    model: m.model ?? null,
    inputTokens: m.inputTokens ?? 0,
    outputTokens: m.outputTokens ?? 0,
    costMicroUsd: m.costMicroUsd ?? 0,
    outcome: m.outcome ?? null,
    createdAt: now,
  });
  await db.update(agentConversations).set({ updatedAt: now }).where(eq(agentConversations.id, m.conversationId));
  return id;
}

export const HISTORY_LIMIT = 12;

/** Texte des derniers messages (12 par défaut), dans l'ordre chronologique. Ne commence jamais par une réponse. */
export async function loadHistory(
  db: Db,
  conversationId: string,
  limit = HISTORY_LIMIT,
): Promise<Array<{ role: "user" | "assistant"; content: string }>> {
  const rows = await db
    .select({ role: agentMessages.role, content: agentMessages.content })
    .from(agentMessages)
    .where(eq(agentMessages.conversationId, conversationId))
    .orderBy(desc(agentMessages.createdAt), desc(sql`${agentMessages}.rowid`))
    .limit(limit);
  const chronological = rows.reverse().filter((r) => r.content.trim() !== "");
  while (chronological[0]?.role === "assistant") chronological.shift();
  return chronological;
}

/** Vrai si la dernière réponse de la conversation a atteint la limite de tours d'outils (le tour suivant passe au modèle approfondi). */
export async function lastAnswerHitLimit(db: Db, conversationId: string): Promise<boolean> {
  const [row] = await db
    .select({ outcome: agentMessages.outcome })
    .from(agentMessages)
    .where(and(eq(agentMessages.conversationId, conversationId), eq(agentMessages.role, "assistant")))
    .orderBy(desc(agentMessages.createdAt), desc(sql`${agentMessages}.rowid`))
    .limit(1);
  return row?.outcome === "limit";
}

function parseSources(raw: string): Source[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? (v as Source[]) : [];
  } catch {
    return [];
  }
}

/** Conversation la plus récente du principal pour cet agent, avec ses messages ; `null` s'il n'en a pas. */
export async function latestConversation(db: Db, agent: AgentRef, principal: Principal): Promise<ConversationDTO | null> {
  const [conv] = await db
    .select({ id: agentConversations.id })
    .from(agentConversations)
    .where(mine(agent, principal))
    .orderBy(desc(agentConversations.updatedAt), desc(sql`${agentConversations}.rowid`))
    .limit(1);
  if (!conv) return null;
  const rows = await db
    .select()
    .from(agentMessages)
    .where(eq(agentMessages.conversationId, conv.id))
    .orderBy(asc(agentMessages.createdAt), asc(sql`${agentMessages}.rowid`));
  const messages: ChatMessageDTO[] = rows.map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    sources: parseSources(r.sources),
    feedback: r.feedback === 1 ? 1 : r.feedback === -1 ? -1 : null,
    createdAt: r.createdAt.toISOString(),
  }));
  return { id: conv.id, messages };
}

/** Supprime les messages et actions de conversations (explicite, indépendant des cascades du pilote), puis les conversations. */
async function deleteConversationsWhere(db: Db, where: SQL | undefined): Promise<number> {
  const ids = db.select({ id: agentConversations.id }).from(agentConversations).where(where);
  await db.delete(agentPendingActions).where(inArray(agentPendingActions.conversationId, ids));
  await db.delete(agentMessages).where(inArray(agentMessages.conversationId, ids));
  const res = await db.delete(agentConversations).where(where);
  return res.rowsAffected;
}

/** Supprime une conversation du principal. Faux si elle n'existe pas ou appartient à quelqu'un d'autre. */
export async function deleteConversation(db: Db, agent: AgentRef, principal: Principal, conversationId: string): Promise<boolean> {
  return (await deleteConversationsWhere(db, and(eq(agentConversations.id, conversationId), mine(agent, principal)))) > 0;
}

/** Supprime toutes les conversations du principal pour cet agent ; renvoie leur nombre. */
export async function deleteAllConversations(db: Db, agent: AgentRef, principal: Principal): Promise<number> {
  return deleteConversationsWhere(db, mine(agent, principal));
}

/**
 * Rétention : supprime les conversations inactives depuis plus de `days` jours (AGENT_LOG_RETENTION_DAYS, 30 par défaut).
 * Supprime aussi les messages et actions sans conversation : une réponse interrompue peut être journalisée juste après la
 * suppression de sa conversation si les clés étrangères ne sont pas appliquées par la base. Rien ne doit survivre à la rétention.
 */
export async function purgeExpiredConversations(db: Db, now = new Date(), days = retentionDays()): Promise<number> {
  const purged = await deleteConversationsWhere(db, lt(agentConversations.updatedAt, new Date(now.getTime() - days * DAY_MS)));
  const existing = db.select({ id: agentConversations.id }).from(agentConversations);
  await db.delete(agentPendingActions).where(notInArray(agentPendingActions.conversationId, existing));
  await db.delete(agentMessages).where(notInArray(agentMessages.conversationId, existing));
  return purged;
}

/** Avis (1 ou -1) sur un message assistant d'une conversation du principal. Faux sinon. */
export async function setFeedback(
  db: Db,
  agent: AgentRef,
  principal: Principal,
  messageId: string,
  value: 1 | -1,
): Promise<boolean> {
  const res = await db
    .update(agentMessages)
    .set({ feedback: value })
    .where(
      and(
        eq(agentMessages.id, messageId),
        eq(agentMessages.role, "assistant"),
        inArray(agentMessages.conversationId, myConversationIds(db, agent, principal)),
      ),
    );
  return res.rowsAffected > 0;
}

// ---------------------------------------------------------------------------
// Lectures agrégées pour l'agent admin : jamais l'identité de l'auteur.
// ---------------------------------------------------------------------------

/** Texte normalisé pour regrouper des questions : minuscules, espaces et ponctuation finale réduits. */
const normalizeQuestion = (q: string) =>
  q.toLowerCase().replace(/\s+/g, " ").trim().replace(/[\s?!.…]+$/u, "");

const AGGREGATE_SCAN_LIMIT = 5000;

/** Longueur maximale d'une question renvoyée par `topQuestions`. */
const TOP_QUESTION_MAX = 200;

/** Question telle que saisie (espaces superflus retirés), coupée à la limite d'un mot avec « … » si elle est trop longue. */
function displayQuestion(raw: string): string {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text.length <= TOP_QUESTION_MAX) return text;
  const cut = text.slice(0, TOP_QUESTION_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > TOP_QUESTION_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.!?…-]+$/u, "")}…`;
}

export async function topQuestions(
  db: Db,
  q: { agent: string; from: Date; to: Date; limit: number },
): Promise<Array<{ question: string; count: number }>> {
  const rows = await db
    .select({ content: agentMessages.content, createdAt: agentMessages.createdAt })
    .from(agentMessages)
    .innerJoin(agentConversations, eq(agentConversations.id, agentMessages.conversationId))
    .where(
      and(
        eq(agentConversations.agent, q.agent),
        eq(agentMessages.role, "user"),
        gte(agentMessages.createdAt, q.from),
        lt(agentMessages.createdAt, q.to),
      ),
    )
    .orderBy(desc(agentMessages.createdAt))
    .limit(AGGREGATE_SCAN_LIMIT);
  // Regroupement insensible à la casse et aux espaces ; le texte renvoyé est la première saisie du groupe (la plus ancienne de la
  // période scannée), pas la forme normalisée.
  const groups = new Map<string, { count: number; first: string; at: number }>();
  for (const r of rows) {
    const key = normalizeQuestion(r.content);
    if (!key) continue;
    const at = r.createdAt.getTime();
    const g = groups.get(key);
    if (!g) groups.set(key, { count: 1, first: r.content, at });
    else {
      g.count++;
      if (at < g.at) {
        g.first = r.content;
        g.at = at;
      }
    }
  }
  return [...groups.values()]
    .map((g) => ({ question: displayQuestion(g.first), count: g.count }))
    .sort((a, b) => b.count - a.count || a.question.localeCompare(b.question))
    .slice(0, Math.max(0, q.limit));
}

export interface FeedbackSummary {
  up: number;
  down: number;
  /** Réponses notées (up + down). */
  total: number;
  recentDown: Array<{ question: string; answer: string; at: string }>;
}

/** `excerpts: false` ne lit aucun texte (compteurs seuls, `recentDown` vide) : pour un lecteur qui n'a pas le droit de voir les échanges. */
export async function feedbackSummary(db: Db, q: { agent: string; from: Date; to: Date; excerpts?: boolean }): Promise<FeedbackSummary> {
  const inRange = and(
    eq(agentConversations.agent, q.agent),
    eq(agentMessages.role, "assistant"),
    gte(agentMessages.createdAt, q.from),
    lt(agentMessages.createdAt, q.to),
  );
  const [counts] = await db
    .select({
      up: sql<number>`coalesce(sum(case when ${agentMessages.feedback} = 1 then 1 else 0 end), 0)`,
      down: sql<number>`coalesce(sum(case when ${agentMessages.feedback} = -1 then 1 else 0 end), 0)`,
    })
    .from(agentMessages)
    .innerJoin(agentConversations, eq(agentConversations.id, agentMessages.conversationId))
    .where(inRange);
  const up = Number(counts?.up ?? 0);
  const down = Number(counts?.down ?? 0);
  if (q.excerpts === false) return { up, down, total: up + down, recentDown: [] };
  const downs = await db
    .select({ id: agentMessages.id, conv: agentMessages.conversationId, content: agentMessages.content, at: agentMessages.createdAt })
    .from(agentMessages)
    .innerJoin(agentConversations, eq(agentConversations.id, agentMessages.conversationId))
    .where(and(inRange, eq(agentMessages.feedback, -1)))
    .orderBy(desc(agentMessages.createdAt))
    .limit(10);
  const recentDown = [];
  for (const d of downs) {
    // Question = dernier message utilisateur écrit avant cette réponse dans la même conversation.
    const [asked] = await db
      .select({ content: agentMessages.content })
      .from(agentMessages)
      .where(
        and(
          eq(agentMessages.conversationId, d.conv),
          eq(agentMessages.role, "user"),
          sql`${agentMessages}.rowid < (select rowid from agent_messages where id = ${d.id})`,
        ),
      )
      .orderBy(desc(sql`${agentMessages}.rowid`))
      .limit(1);
    recentDown.push({ question: asked?.content ?? "", answer: d.content, at: d.at.toISOString() });
  }
  return { up, down, total: up + down, recentDown };
}
