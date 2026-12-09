import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { leaderboardScores, leaderboards, players, type Leaderboard } from "@/db/schema";
import { ApiError } from "@/lib/api/v1";
import { SCORE_LIMIT_MAX, SCORE_LIMIT_WINDOW_MS, hitRateLimit, scoreLimitKey } from "./rate-limit";

export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;

export type LeaderboardEntry = { rank: number; display_name: string; score: number; is_me: boolean };

export async function findLeaderboard(db: Db, gameId: string, key: string): Promise<Leaderboard> {
  const [lb] = await db
    .select()
    .from(leaderboards)
    .where(and(eq(leaderboards.gameId, gameId), eq(leaderboards.key, key)))
    .limit(1);
  if (!lb) throw new ApiError(404, "not_found", "Classement inconnu pour ce jeu.");
  return lb;
}

/** Meilleur = plus grand pour `desc`, plus petit pour `asc`. */
const better = (lb: Leaderboard, score: number) =>
  lb.order === "desc" ? gt(leaderboardScores.score, score) : lt(leaderboardScores.score, score);

/** Rang de compétition : 1 + nombre de joueurs strictement meilleurs (les ex æquo partagent le rang). */
async function rankOf(db: Db, lb: Leaderboard, score: number): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(leaderboardScores)
    .where(and(eq(leaderboardScores.leaderboardId, lb.id), better(lb, score)));
  return 1 + (row?.n ?? 0);
}

// Ordre total et déterministe : score, puis ancienneté du score, puis identifiant.
const orderBy = (lb: Leaderboard) => [
  lb.order === "desc" ? desc(leaderboardScores.score) : asc(leaderboardScores.score),
  asc(leaderboardScores.updatedAt),
  asc(leaderboardScores.playerId),
];

async function page(db: Db, lb: Leaderboard, limit: number, offset: number, meId: string | null): Promise<LeaderboardEntry[]> {
  const rows = await db
    .select({ playerId: leaderboardScores.playerId, score: leaderboardScores.score, displayName: players.displayName })
    .from(leaderboardScores)
    .innerJoin(players, eq(players.id, leaderboardScores.playerId))
    .where(eq(leaderboardScores.leaderboardId, lb.id))
    .orderBy(...orderBy(lb))
    .limit(limit)
    .offset(offset);
  const first = rows[0];
  if (!first) return [];
  let rank = offset === 0 ? 1 : await rankOf(db, lb, first.score);
  return rows.map((r, i) => {
    if (i > 0 && r.score !== rows[i - 1]!.score) rank = offset + i + 1;
    return { rank, display_name: r.displayName, score: r.score, is_me: r.playerId === meId };
  });
}

/** Top N (sans contexte joueur) : pour la page publique. Seul le pseudo est exposé. */
export const topEntries = (db: Db, lb: Leaderboard, limit = DEFAULT_LIMIT) => page(db, lb, limit, 0, null);

/** Classement d'un jeu : top N, ou fenêtre de N entrées centrée sur le joueur (`aroundMe`). */
export async function getLeaderboard(
  db: Db,
  gameId: string,
  key: string,
  playerId: string,
  opts: { limit?: number; aroundMe?: boolean } = {},
) {
  const lb = await findLeaderboard(db, gameId, key);
  const limit = opts.limit ?? DEFAULT_LIMIT;
  const [mine] = await db
    .select()
    .from(leaderboardScores)
    .where(and(eq(leaderboardScores.leaderboardId, lb.id), eq(leaderboardScores.playerId, playerId)))
    .limit(1);

  let offset = 0;
  if (opts.aroundMe && mine) {
    const [ahead] = await db
      .select({ n: count() })
      .from(leaderboardScores)
      .where(
        and(
          eq(leaderboardScores.leaderboardId, lb.id),
          or(
            better(lb, mine.score),
            and(
              eq(leaderboardScores.score, mine.score),
              or(
                lt(leaderboardScores.updatedAt, mine.updatedAt),
                and(eq(leaderboardScores.updatedAt, mine.updatedAt), lt(leaderboardScores.playerId, mine.playerId)),
              ),
            ),
          ),
        ),
      );
    offset = Math.max(0, (ahead?.n ?? 0) - Math.floor(limit / 2));
  }
  const entries = await page(db, lb, limit, offset, playerId);
  return {
    leaderboard: { key: lb.key, name: lb.name, order: lb.order },
    entries,
    me: mine ? { rank: await rankOf(db, lb, mine.score), score: mine.score } : null,
  };
}

/**
 * Enregistre un score : on garde le meilleur selon l'ordre du classement (UPSERT conditionnel atomique).
 * Rate limit : 30 envois par minute et par joueur (429 `rate_limited`).
 */
export async function submitScore(db: Db, gameId: string, key: string, playerId: string, score: number, now = new Date()) {
  const wait = await hitRateLimit(db, scoreLimitKey(playerId), SCORE_LIMIT_MAX, SCORE_LIMIT_WINDOW_MS, now);
  if (wait > 0) {
    throw new ApiError(429, "rate_limited", "Trop de scores envoyés. Réessayez plus tard.", { "Retry-After": String(wait) });
  }
  const lb = await findLeaderboard(db, gameId, key);
  // Bornes du classement (0 ≤ score ≤ 1e9 par défaut) : un score hors bornes n'est jamais enregistré.
  if (!Number.isSafeInteger(score) || score < lb.minScore || score > lb.maxScore) {
    throw new ApiError(422, "score_out_of_range", `Score hors bornes pour ce classement (${lb.minScore} à ${lb.maxScore}).`, {}, { min: lb.minScore, max: lb.maxScore });
  }
  const op = lb.order === "desc" ? ">" : "<";
  const written = await db
    .insert(leaderboardScores)
    .values({ id: randomUUID(), leaderboardId: lb.id, playerId, score, updatedAt: now })
    .onConflictDoUpdate({
      target: [leaderboardScores.leaderboardId, leaderboardScores.playerId],
      set: { score, updatedAt: now },
      setWhere: sql`excluded.score ${sql.raw(op)} ${leaderboardScores.score}`,
    })
    .returning({ id: leaderboardScores.id });
  const [row] = await db
    .select({ score: leaderboardScores.score })
    .from(leaderboardScores)
    .where(and(eq(leaderboardScores.leaderboardId, lb.id), eq(leaderboardScores.playerId, playerId)))
    .limit(1);
  const best = row?.score ?? score;
  return {
    leaderboard: lb.key,
    submitted: score,
    best,
    improved: written.length > 0,
    rank: await rankOf(db, lb, best),
  };
}

/** Top N de chaque classement d'un jeu (page publique). */
export async function listPublicLeaderboards(db: Db, gameId: string, limit = DEFAULT_LIMIT) {
  const lbs = await db.select().from(leaderboards).where(eq(leaderboards.gameId, gameId)).orderBy(asc(leaderboards.createdAt), asc(leaderboards.key));
  const out: { key: string; name: string; order: Leaderboard["order"]; entries: LeaderboardEntry[] }[] = [];
  for (const lb of lbs) out.push({ key: lb.key, name: lb.name, order: lb.order, entries: await topEntries(db, lb, limit) });
  return out;
}
