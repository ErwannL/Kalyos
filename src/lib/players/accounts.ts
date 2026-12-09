import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  achievements,
  apiTokens,
  cloudSaves,
  games,
  leaderboardScores,
  leaderboards,
  loginAttempts,
  playerAchievements,
  playerSessions,
  players,
  subscriptions,
  type Player,
} from "@/db/schema";
import { hashPassword, verifyDummy, verifyPassword } from "@/lib/auth/password";
import { clearFailures, hashForKey, recordFailure, retryAfterSeconds } from "@/lib/auth/rate-limit";
import { saveWriteKeyPrefix, scoreLimitKey } from "@/lib/platform/rate-limit";
import { CONSENT_VERSION, playerLoginSchema, registerSchema } from "./validation";
import { listLinkedGames } from "./tokens";

export class EmailTakenError extends Error {
  constructor() {
    super("Un compte existe déjà avec cette adresse e-mail.");
  }
}

// Clés de rate limiting préfixées : séparées de celles du staff (table `login_attempts` partagée).
const loginEmailKey = (email: string) => `player-login:email:${hashForKey(email)}`;
const loginKeys = (email: string, ip: string | null) => [
  loginEmailKey(email),
  ...(ip ? [`player-login:ip:${ip}`] : []),
];
// Sans IP de confiance, une clé globale (plus large) borne quand même les inscriptions en masse.
const SIGNUP_MAX_PER_IP = 10;
const SIGNUP_MAX_GLOBAL = 100;
const signupKey = (ip: string | null) => (ip ? `player-signup:ip:${ip}` : "player-signup:global");

export type RegisterResult =
  | { status: 201; player: Player }
  | { status: 400; message: string }
  | { status: 409 }
  | { status: 429; retryAfter: number };

/** Inscription : validation zod, consentement obligatoire, rate limit (chaque tentative compte). */
export async function registerPlayer(db: Db, input: unknown, ip: string | null, now = new Date()): Promise<RegisterResult> {
  const key = signupKey(ip);
  const retryAfter = await retryAfterSeconds(db, [key], now, ip ? SIGNUP_MAX_PER_IP : SIGNUP_MAX_GLOBAL);
  if (retryAfter > 0) return { status: 429, retryAfter };
  await recordFailure(db, [key], now);

  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { status: 400, message: parsed.error.issues[0]?.message ?? "Données invalides." };
  const data = parsed.data;

  const [existing] = await db.select({ id: players.id }).from(players).where(eq(players.email, data.email)).limit(1);
  if (existing) return { status: 409 };

  const player: Player = {
    id: randomUUID(),
    email: data.email,
    displayName: data.displayName,
    passwordHash: await hashPassword(data.password),
    consentVersion: CONSENT_VERSION,
    consentAt: now,
    createdAt: now,
    deletedAt: null,
  };
  try {
    await db.insert(players).values(player);
  } catch {
    return { status: 409 }; // course sur la contrainte d'unicité
  }
  return { status: 201, player };
}

export type AuthResult =
  | { status: 200; player: Player }
  | { status: 400 | 401 }
  | { status: 429; retryAfter: number };

/** Vérification e-mail + mot de passe, partagée par le web et l'API (même rate limiting). */
export async function authenticatePlayer(db: Db, input: unknown, ip: string | null, now = new Date()): Promise<AuthResult> {
  const parsed = playerLoginSchema.safeParse(input);
  if (!parsed.success) return { status: 400 };
  const { email, password } = parsed.data;
  const keys = loginKeys(email, ip);

  const retryAfter = await retryAfterSeconds(db, keys, now);
  if (retryAfter > 0) return { status: 429, retryAfter };

  const [row] = await db.select().from(players).where(eq(players.email, email)).limit(1);
  const player = row && !row.deletedAt ? row : undefined;
  let ok = false;
  if (player) ok = await verifyPassword(player.passwordHash, password);
  else await verifyDummy(password);

  if (!player || !ok) {
    await recordFailure(db, keys, now);
    return { status: 401 };
  }
  await clearFailures(db, [keys[0]!]);
  return { status: 200, player };
}

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** Toutes les données personnelles du joueur (hors secrets : ni hash du mot de passe, ni jetons). */
export async function exportPlayerData(db: Db, playerId: string, now = new Date()) {
  const [player] = await db.select().from(players).where(eq(players.id, playerId)).limit(1);
  if (!player) return null;
  const sessions = await db.select().from(playerSessions).where(eq(playerSessions.playerId, playerId));
  const tokens = await db
    .select({ t: apiTokens, gameSlug: games.slug })
    .from(apiTokens)
    .innerJoin(games, eq(games.id, apiTokens.gameId))
    .where(eq(apiTokens.playerId, playerId));
  const saves = await db
    .select({ s: cloudSaves, gameSlug: games.slug })
    .from(cloudSaves)
    .innerJoin(games, eq(games.id, cloudSaves.gameId))
    .where(eq(cloudSaves.playerId, playerId));
  const unlocked = await db
    .select({ at: playerAchievements.unlockedAt, key: achievements.key, name: achievements.name, gameSlug: games.slug })
    .from(playerAchievements)
    .innerJoin(achievements, eq(achievements.id, playerAchievements.achievementId))
    .innerJoin(games, eq(games.id, achievements.gameId))
    .where(eq(playerAchievements.playerId, playerId));
  const scores = await db
    .select({ s: leaderboardScores, key: leaderboards.key, name: leaderboards.name, gameSlug: games.slug })
    .from(leaderboardScores)
    .innerJoin(leaderboards, eq(leaderboards.id, leaderboardScores.leaderboardId))
    .innerJoin(games, eq(games.id, leaderboards.gameId))
    .where(eq(leaderboardScores.playerId, playerId));
  const newsletter = await db
    .select({ s: subscriptions, gameSlug: games.slug })
    .from(subscriptions)
    .leftJoin(games, eq(games.id, subscriptions.gameId))
    .where(eq(subscriptions.playerId, playerId));
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return {
    exported_at: now.toISOString(),
    player: {
      id: player.id,
      email: player.email,
      display_name: player.displayName,
      consent_version: player.consentVersion,
      consent_at: iso(player.consentAt),
      created_at: iso(player.createdAt),
    },
    web_sessions: sessions.map((s) => ({ created_at: iso(s.createdAt), expires_at: iso(s.expiresAt) })),
    linked_games: (await listLinkedGames(db, playerId, now)).map((g) => ({
      slug: g.slug,
      name: g.name,
      linked_at: iso(g.linkedAt),
      last_used_at: iso(g.lastUsedAt),
    })),
    cloud_saves: saves.map(({ s, gameSlug }) => ({
      game: gameSlug,
      slot: s.slot,
      version: s.version,
      checksum: s.checksum,
      updated_at: iso(s.updatedAt),
      data: parseJson(s.data),
    })),
    achievements: unlocked.map((u) => ({ game: u.gameSlug, key: u.key, name: u.name, unlocked_at: iso(u.at) })),
    leaderboard_scores: scores.map(({ s, key, name, gameSlug }) => ({
      game: gameSlug,
      leaderboard: key,
      leaderboard_name: name,
      score: s.score,
      updated_at: iso(s.updatedAt),
    })),
    // Abonnements créés depuis le compte (player_id) (sans jetons ni empreintes).
    newsletter_subscriptions: newsletter.map(({ s, gameSlug }) => ({
      list: s.gameId ? (gameSlug ?? "jeu-supprime") : "newsletter",
      consent_at: iso(s.consentAt),
      consent_text_version: s.consentTextVersion,
      confirmed_at: iso(s.confirmedAt),
      source: s.source,
    })),
    api_tokens: tokens.map(({ t, gameSlug }) => ({
      id: t.id,
      game: gameSlug,
      scope: t.scope,
      created_at: iso(t.createdAt),
      expires_at: iso(t.expiresAt),
      last_used_at: iso(t.lastUsedAt),
      revoked_at: iso(t.revokedAt),
    })),
  };
}

export type DeleteResult = { status: 204 | 400 | 401 } | { status: 429; retryAfter: number };

/**
 * Suppression du compte, confirmée par le mot de passe : jetons d'API, sessions et abonnements newsletter (rattachés par player_id) supprimés,
 * puis la ligne du joueur elle-même. Rien n'est conservé.
 */
export async function deletePlayerAccount(db: Db, playerId: string, password: unknown, now = new Date()): Promise<DeleteResult> {
  if (typeof password !== "string" || !password || password.length > 256) return { status: 400 };
  const key = `player-delete:${playerId}`;
  const retryAfter = await retryAfterSeconds(db, [key], now);
  if (retryAfter > 0) return { status: 429, retryAfter };

  const [player] = await db.select().from(players).where(eq(players.id, playerId)).limit(1);
  if (!player || !(await verifyPassword(player.passwordHash, password))) {
    await recordFailure(db, [key], now);
    return { status: 401 };
  }
  // Suppression explicite (indépendante des cascades du pilote), atomique : données de jeu, sessions, jetons.
  await db.transaction(async (tx) => {
    await tx.delete(cloudSaves).where(eq(cloudSaves.playerId, playerId));
    await tx.delete(playerAchievements).where(eq(playerAchievements.playerId, playerId));
    await tx.delete(leaderboardScores).where(eq(leaderboardScores.playerId, playerId));
    await tx.delete(apiTokens).where(eq(apiTokens.playerId, playerId));
    await tx.delete(playerSessions).where(eq(playerSessions.playerId, playerId));
    await tx.delete(loginAttempts).where(eq(loginAttempts.key, scoreLimitKey(playerId)));
    await tx.delete(loginAttempts).where(like(loginAttempts.key, `${saveWriteKeyPrefix(playerId)}%`));
    await tx.delete(loginAttempts).where(eq(loginAttempts.key, loginEmailKey(player.email)));
    await tx.delete(subscriptions).where(eq(subscriptions.playerId, playerId));
    await tx.delete(players).where(eq(players.id, playerId));
  });
  await clearFailures(db, [key]);
  return { status: 204 };
}
