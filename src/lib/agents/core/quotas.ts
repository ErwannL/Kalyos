import { eq, sql, and } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agentUsageDaily } from "@/db/schema";
import { hitRateLimit } from "@/lib/platform/rate-limit";
import { principalKey } from "./principal-key";
import type { AgentDefinition, AgentLimits, Principal } from "./types";

type Env = Record<string, string | undefined>;

function intFrom(raw: string | undefined, fallback: number, min = 1): number {
  const n = Number(raw);
  return Number.isFinite(n) && Number.isInteger(n) && n >= min ? n : fallback;
}
function numFrom(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const DEFAULT_LIMITS: AgentLimits = { messagesPerHour: 20, dailyCostCapUsd: 2, maxToolRounds: 6, maxOutputTokens: 2048 };
export const HOUR_MS = 60 * 60 * 1000;

/** Limites d'un agent : valeurs par défaut, puis environnement, puis `agent.limits`. */
export function agentLimits(agent: Pick<AgentDefinition, "limits">, env: Env = process.env): AgentLimits {
  return {
    messagesPerHour: intFrom(env.AGENT_MESSAGES_PER_HOUR, DEFAULT_LIMITS.messagesPerHour),
    dailyCostCapUsd: numFrom(env.AGENT_DAILY_COST_CAP_USD, DEFAULT_LIMITS.dailyCostCapUsd),
    maxToolRounds: intFrom(env.AGENT_MAX_TOOL_ROUNDS, DEFAULT_LIMITS.maxToolRounds, 0),
    maxOutputTokens: intFrom(env.AGENT_MAX_OUTPUT_TOKENS, DEFAULT_LIMITS.maxOutputTokens, 16),
    ...agent.limits,
  };
}

/** Limite par IP et par heure (utilisée seulement si l'IP est connue, c'est-à-dire si TRUST_PROXY_HEADER est réglé). */
export const messagesPerHourIp = (env: Env = process.env) => intFrom(env.AGENT_MESSAGES_PER_HOUR_IP, 60);
/** Rétention du journal en jours (0 interdit : minimum 1). */
export const retentionDays = (env: Env = process.env) => intFrom(env.AGENT_LOG_RETENTION_DAYS, 30);

export type QuotaCheck = { ok: true } | { ok: false; retryAfter: number };

/** Limite horaire par personne, puis par IP. Chaque appel compte pour une demande. */
export async function checkRateLimit(
  db: Db,
  agent: Pick<AgentDefinition, "id" | "limits">,
  principal: Principal,
  ip: string | null,
  now = new Date(),
  env: Env = process.env,
): Promise<QuotaCheck> {
  const limits = agentLimits(agent, env);
  const byPerson = await hitRateLimit(db, `agent:${agent.id}:${principalKey(principal)}`, limits.messagesPerHour, HOUR_MS, now);
  if (byPerson > 0) return { ok: false, retryAfter: byPerson };
  if (ip) {
    const byIp = await hitRateLimit(db, `agent:${agent.id}:ip:${ip}`, messagesPerHourIp(env), HOUR_MS, now);
    if (byIp > 0) return { ok: false, retryAfter: byIp };
  }
  return { ok: true };
}

/** Jour UTC « AAAA-MM-JJ ». */
export const utcDay = (now: Date) => now.toISOString().slice(0, 10);

export interface DailyCap {
  ok: boolean;
  usedMicroUsd: number;
  capMicroUsd: number;
}

/** Plafond de coût quotidien de l'agent : `ok` faux une fois atteint (plus aucun appel au modèle ce jour-là). */
export async function checkDailyCap(
  db: Db,
  agent: Pick<AgentDefinition, "id" | "limits">,
  now = new Date(),
  env: Env = process.env,
): Promise<DailyCap> {
  const capMicroUsd = Math.round(agentLimits(agent, env).dailyCostCapUsd * 1_000_000);
  const [row] = await db
    .select({ cost: agentUsageDaily.costMicroUsd })
    .from(agentUsageDaily)
    .where(and(eq(agentUsageDaily.agent, agent.id), eq(agentUsageDaily.day, utcDay(now))))
    .limit(1);
  const usedMicroUsd = row?.cost ?? 0;
  return { ok: usedMicroUsd < capMicroUsd, usedMicroUsd, capMicroUsd };
}

/** Ajoute un message et sa consommation au total du jour (UPSERT atomique). */
export async function recordUsage(
  db: Db,
  agentId: string,
  usage: { inputTokens: number; outputTokens: number; costMicroUsd: number },
  now = new Date(),
): Promise<void> {
  const day = utcDay(now);
  await db
    .insert(agentUsageDaily)
    .values({ agent: agentId, day, messages: 1, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costMicroUsd: usage.costMicroUsd })
    .onConflictDoUpdate({
      target: [agentUsageDaily.agent, agentUsageDaily.day],
      set: {
        messages: sql`${agentUsageDaily.messages} + 1`,
        inputTokens: sql`${agentUsageDaily.inputTokens} + ${usage.inputTokens}`,
        outputTokens: sql`${agentUsageDaily.outputTokens} + ${usage.outputTokens}`,
        costMicroUsd: sql`${agentUsageDaily.costMicroUsd} + ${usage.costMicroUsd}`,
      },
    });
}
