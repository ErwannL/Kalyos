import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/db/client";
import { apiTokens, games, players, type ApiToken, type ApiTokenScope, type Player } from "@/db/schema";
import { hashToken } from "./sessions";

export const API_TOKEN_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
export const API_TOKEN_PREFIX = "kly_";
const LAST_USED_GRANULARITY_MS = 60 * 1000;

export async function createApiToken(
  db: Db,
  input: { playerId: string; gameId: string; scope?: ApiTokenScope },
  now = new Date(),
) {
  const token = API_TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + API_TOKEN_DURATION_MS);
  // Hygiène : on retire les jetons expirés de ce joueur.
  await db.delete(apiTokens).where(and(eq(apiTokens.playerId, input.playerId), lt(apiTokens.expiresAt, now)));
  await db.insert(apiTokens).values({
    id: randomUUID(),
    tokenHash: hashToken(token),
    playerId: input.playerId,
    gameId: input.gameId,
    scope: input.scope ?? "play",
    expiresAt,
    createdAt: now,
  });
  return { token, expiresAt };
}

export type VerifiedToken = {
  token: ApiToken;
  player: Player;
  game: { id: string; slug: string; name: string };
};

/** Jeton valide : existe (par hash), non révoqué, non expiré, joueur non supprimé. */
export async function verifyApiToken(db: Db, token: string, now = new Date()): Promise<VerifiedToken | null> {
  const [row] = await db
    .select({
      token: apiTokens,
      player: players,
      game: { id: games.id, slug: games.slug, name: games.name },
    })
    .from(apiTokens)
    .innerJoin(players, eq(players.id, apiTokens.playerId))
    .innerJoin(games, eq(games.id, apiTokens.gameId))
    .where(eq(apiTokens.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return null;
  if (row.token.revokedAt || row.token.expiresAt.getTime() <= now.getTime() || row.player.deletedAt) return null;
  const last = row.token.lastUsedAt?.getTime() ?? 0;
  if (now.getTime() - last >= LAST_USED_GRANULARITY_MS) {
    await db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.token.id));
    row.token.lastUsedAt = now;
  }
  return row;
}

export async function revokeApiToken(db: Db, tokenId: string, now = new Date()) {
  await db
    .update(apiTokens)
    .set({ revokedAt: now })
    .where(and(eq(apiTokens.id, tokenId), isNull(apiTokens.revokedAt)));
}

/** Jeux pour lesquels le joueur a un jeton actif (non révoqué, non expiré). */
export async function listLinkedGames(db: Db, playerId: string, now = new Date()) {
  const rows = await db
    .select({
      slug: games.slug,
      name: games.name,
      lastUsedAt: apiTokens.lastUsedAt,
      createdAt: apiTokens.createdAt,
      expiresAt: apiTokens.expiresAt,
    })
    .from(apiTokens)
    .innerJoin(games, eq(games.id, apiTokens.gameId))
    .where(and(eq(apiTokens.playerId, playerId), or(isNull(apiTokens.revokedAt))));
  const bySlug = new Map<string, { slug: string; name: string; lastUsedAt: Date | null; linkedAt: Date }>();
  for (const r of rows) {
    if (r.expiresAt.getTime() <= now.getTime()) continue;
    const prev = bySlug.get(r.slug);
    const lastUsedAt =
      [prev?.lastUsedAt, r.lastUsedAt].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ??
      null;
    const linkedAt = prev && prev.linkedAt < r.createdAt ? prev.linkedAt : r.createdAt;
    bySlug.set(r.slug, { slug: r.slug, name: r.name, lastUsedAt, linkedAt });
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
}
