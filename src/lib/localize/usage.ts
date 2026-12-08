import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { aiUsage } from "@/db/schema";
import type { Usage } from "./translator";

export const DEFAULT_DAILY_TOKEN_LIMIT = 50_000;
// Tarif indicatif en micro-dollars par token (= dollars par million de tokens) ; coût estimé, pas facturé.
const INPUT_MICRO_USD_PER_TOKEN = 1;
const OUTPUT_MICRO_USD_PER_TOKEN = 5;

export class QuotaExceededError extends Error {
  constructor(
    readonly used: number,
    readonly needed: number,
    readonly limit: number,
  ) {
    super(
      `Quota journalier d'IA dépassé : ${used} tokens déjà consommés aujourd'hui, ${needed} estimés pour cette traduction, limite ${limit}. Réessayez demain (UTC) ou réduisez la sélection.`,
    );
  }
}

/** Jour UTC au format AAAA-MM-JJ. */
export const dayKey = (now: Date): string => now.toISOString().slice(0, 10);

export function dailyTokenLimit(env: Record<string, string | undefined> = process.env): number {
  const raw = env.LOCALIZE_DAILY_TOKEN_LIMIT?.trim();
  if (!raw || !/^\d+$/.test(raw)) return DEFAULT_DAILY_TOKEN_LIMIT;
  return Number(raw);
}

export async function tokensUsedToday(db: Db, userId: string, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ i: aiUsage.inputTokens, o: aiUsage.outputTokens })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, dayKey(now))));
  return row ? row.i + row.o : 0;
}

/** À appeler AVANT tout appel au modèle : refuse si la consommation du jour plus l'estimation dépasse la limite. */
export async function assertQuota(db: Db, userId: string, estimatedTokens: number, now = new Date(), limit = dailyTokenLimit()): Promise<void> {
  const used = await tokensUsedToday(db, userId, now);
  if (used + estimatedTokens > limit) throw new QuotaExceededError(used, estimatedTokens, limit);
}

export async function recordUsage(db: Db, userId: string, usage: Usage, now = new Date()): Promise<void> {
  const cost = usage.inputTokens * INPUT_MICRO_USD_PER_TOKEN + usage.outputTokens * OUTPUT_MICRO_USD_PER_TOKEN;
  await db
    .insert(aiUsage)
    .values({
      id: crypto.randomUUID(),
      userId,
      day: dayKey(now),
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costMicroUsd: cost,
    })
    .onConflictDoUpdate({
      target: [aiUsage.userId, aiUsage.day],
      set: {
        inputTokens: sql`${aiUsage.inputTokens} + ${usage.inputTokens}`,
        outputTokens: sql`${aiUsage.outputTokens} + ${usage.outputTokens}`,
        costMicroUsd: sql`${aiUsage.costMicroUsd} + ${cost}`,
      },
    });
}
