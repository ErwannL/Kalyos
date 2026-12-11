import { randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agentConversations, agentPendingActions } from "@/db/schema";
import type { Lang } from "@/i18n/config";
import type { PendingActionStatus } from "./protocol";
import { executeTool } from "./tool";
import type { ActionSummary, AgentDefinition, AgentTool, Principal } from "./types";

/** Durée de validité d'une action en attente. */
export const ACTION_TTL_MS = 15 * 60 * 1000;

export interface CreatedAction {
  id: string;
  expiresAt: Date;
}

/** Enregistre une action préparée par le modèle (statut `pending`). Aucun `run` ici. */
export async function createPendingAction(
  db: Db,
  a: { agent: Pick<AgentDefinition, "id">; tool: Pick<AgentTool, "name">; conversationId: string; input: unknown; summary: ActionSummary; now?: Date },
): Promise<CreatedAction> {
  const now = a.now ?? new Date();
  const id = randomUUID();
  const expiresAt = new Date(now.getTime() + ACTION_TTL_MS);
  await db.insert(agentPendingActions).values({
    id,
    conversationId: a.conversationId,
    agent: a.agent.id,
    tool: a.tool.name,
    input: JSON.stringify(a.input ?? {}),
    summary: JSON.stringify(a.summary),
    status: "pending",
    createdAt: now,
    expiresAt,
  });
  return { id, expiresAt };
}

export type DecisionResult =
  | { ok: true; status: PendingActionStatus; message?: string }
  | { ok: false; error: "not_found" | "forbidden" };

function ownerMatches(principal: Principal, row: { playerId: string | null; userId: string | null; visitorId: string | null }): boolean {
  switch (principal.kind) {
    case "player":
      return row.playerId === principal.playerId;
    case "staff":
      return row.userId === principal.userId;
    case "visitor":
      return row.visitorId === principal.visitorId;
  }
}

/** Résumé court et affichable du résultat d'un outil (jamais de donnée brute). */
function resultMessage(data: unknown): string | undefined {
  const m = data && typeof data === "object" ? (data as { message?: unknown }).message : undefined;
  return typeof m === "string" ? m.slice(0, 300) : undefined;
}

/**
 * Décision humaine sur une action en attente. Revérifie propriétaire (celui de la conversation), agent, `agent.allow`
 * et expiration, puis fait passer `pending` à `confirmed` par une MISE À JOUR CONDITIONNELLE : un double clic concurrent
 * n'exécute l'outil qu'une fois. L'outil est alors exécuté avec `confirmed: true` (accès et entrée revalidés).
 */
export async function decidePendingAction(
  db: Db,
  p: { agent: AgentDefinition; principal: Principal; actionId: string; decision: "confirm" | "cancel"; lang?: Lang; now?: Date },
): Promise<DecisionResult> {
  const now = p.now ?? new Date();
  const [row] = await db
    .select({
      action: agentPendingActions,
      playerId: agentConversations.playerId,
      userId: agentConversations.userId,
      visitorId: agentConversations.visitorId,
      lang: agentConversations.lang,
    })
    .from(agentPendingActions)
    .innerJoin(agentConversations, eq(agentConversations.id, agentPendingActions.conversationId))
    .where(eq(agentPendingActions.id, p.actionId))
    .limit(1);
  // Une action d'un autre propriétaire ou d'un autre agent est indiscernable d'une action inconnue.
  if (!row || row.action.agent !== p.agent.id || !ownerMatches(p.principal, row)) return { ok: false, error: "not_found" };
  if (p.agent.allow && !p.agent.allow(p.principal)) return { ok: false, error: "forbidden" };

  const { action } = row;
  const stillPending = and(eq(agentPendingActions.id, action.id), eq(agentPendingActions.status, "pending"));

  if (action.status === "pending" && action.expiresAt.getTime() <= now.getTime()) {
    await db.update(agentPendingActions).set({ status: "expired", decidedAt: now }).where(stillPending);
    return { ok: true, status: "expired" };
  }

  const current = async (): Promise<DecisionResult> => {
    const [r] = await db.select({ status: agentPendingActions.status }).from(agentPendingActions).where(eq(agentPendingActions.id, action.id));
    return { ok: true, status: r?.status ?? action.status };
  };

  if (p.decision === "cancel") {
    const res = await db
      .update(agentPendingActions)
      .set({ status: "cancelled", decidedAt: now })
      .where(and(stillPending, gt(agentPendingActions.expiresAt, now)));
    return res.rowsAffected > 0 ? { ok: true, status: "cancelled" } : current();
  }

  // Seul celui qui gagne la transition pending -> confirmed exécute l'outil.
  const claimed = await db
    .update(agentPendingActions)
    .set({ status: "confirmed", decidedAt: now })
    .where(and(stillPending, gt(agentPendingActions.expiresAt, now)));
  if (claimed.rowsAffected === 0) return current();

  const tool = p.agent.tools.find((t) => t.name === action.tool);
  let input: unknown = {};
  try {
    input = JSON.parse(action.input);
  } catch {
    // Entrée illisible : l'outil la rejettera à la validation.
  }
  const lang: Lang = p.lang ?? (row.lang === "en" ? "en" : "fr");
  const exec = tool
    ? await executeTool(tool, input, { db, principal: p.principal, lang, now, confirmed: true })
    : null;
  const message = exec?.ok ? resultMessage(exec.data) : undefined;
  const status: PendingActionStatus = exec?.ok ? "confirmed" : "failed";
  await db
    .update(agentPendingActions)
    .set({ status, result: JSON.stringify({ ok: !!exec?.ok, error: exec?.error ?? (tool ? undefined : "unknown_tool"), message }) })
    .where(eq(agentPendingActions.id, action.id));
  return { ok: true, status, message };
}
