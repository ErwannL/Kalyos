import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { playerSessions, players, type Player } from "@/db/schema";

export const PLAYER_COOKIE = "kalyos_player";
export const PLAYER_SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export async function createPlayerSession(db: Db, playerId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + PLAYER_SESSION_DURATION_MS);
  await db.insert(playerSessions).values({ id: hashToken(token), playerId, expiresAt, createdAt: now });
  return { token, expiresAt };
}

export async function getPlayerBySession(db: Db, token: string | undefined, now = new Date()): Promise<Player | null> {
  if (!token) return null;
  const id = hashToken(token);
  const [row] = await db
    .select({ player: players, expiresAt: playerSessions.expiresAt })
    .from(playerSessions)
    .innerJoin(players, eq(players.id, playerSessions.playerId))
    .where(eq(playerSessions.id, id))
    .limit(1);
  if (!row) return null;
  if (row.expiresAt.getTime() <= now.getTime()) {
    await db.delete(playerSessions).where(eq(playerSessions.id, id));
    return null;
  }
  if (row.player.deletedAt) return null;
  return row.player;
}

export async function revokePlayerSession(db: Db, token: string | undefined) {
  if (!token) return;
  await db.delete(playerSessions).where(eq(playerSessions.id, hashToken(token)));
}

export function playerCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}
