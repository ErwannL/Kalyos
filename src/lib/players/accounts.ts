import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  achievements,
  agentConversations,
  agentMessages,
  agentPendingActions,
  apiTokens,
  cloudSaves,
  games,
  leaderboardScores,
  leaderboards,
  loginAttempts,
  onboardingProgress,
  onboardingSeen,
  playerAchievements,
  playerLinks,
  playerSessions,
  players,
  subscriptions,
  type Player,
} from "@/db/schema";
import { hashPassword, needsRehash, verifyDummy, verifyPassword } from "@/lib/auth/password";
import { notifyGameOfDeletion, type GameNotifierDeps } from "@/lib/identity/games";
import { clearFailures, hashForKey, recordFailure, retryAfterSeconds } from "@/lib/auth/rate-limit";
import { saveWriteKeyPrefix, scoreLimitKey } from "@/lib/platform/rate-limit";
import { CONSENT_VERSION, playerLoginSchema, registerSchema } from "./validation";
import { listLinkedGames } from "./tokens";
import { exportOnboarding } from "@/lib/onboarding/progress";

// Clés de rate limiting préfixées : séparées de celles du staff (table `login_attempts` partagée). Une clé par identifiant
// de connexion (e-mail ou pseudo, en minuscules), partagée par le web, l'API v1 et l'API interne des jeux.
export const loginKey = (login: string) => `player-login:login:${hashForKey(login.trim().toLowerCase())}`;
const loginKeys = (login: string, ip: string | null) => [loginKey(login), ...(ip ? [`player-login:ip:${ip}`] : [])];

/** Condition « ce pseudo », sans casse (utilise l'index sur lower(username)). */
export const usernameIs = (username: string) => sql`lower(${players.username}) = ${username.trim().toLowerCase()}`;

/** Joueur par identifiant de connexion : e-mail s'il contient « @ » (un pseudo n'en contient jamais), sinon pseudo. */
export async function findPlayerByLogin(db: Db, login: string): Promise<Player | undefined> {
  const value = login.trim().toLowerCase();
  const [row] = await db
    .select()
    .from(players)
    .where(value.includes("@") ? eq(players.email, value) : usernameIs(value))
    .limit(1);
  return row;
}

export async function isUsernameTaken(db: Db, username: string, exceptPlayerId?: string): Promise<boolean> {
  const [row] = await db.select({ id: players.id }).from(players).where(usernameIs(username)).limit(1);
  return !!row && row.id !== exceptPlayerId;
}
// Sans IP de confiance, une clé globale (plus large) borne quand même les inscriptions en masse.
const SIGNUP_MAX_PER_IP = 10;
const SIGNUP_MAX_GLOBAL = 100;
const signupKey = (ip: string | null) => (ip ? `player-signup:ip:${ip}` : "player-signup:global");

export type RegisterResult =
  | { status: 201; player: Player }
  | { status: 400; message: string }
  | { status: 409; field: "email" | "username" }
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
  if (existing) return { status: 409, field: "email" };
  if (await isUsernameTaken(db, data.username)) return { status: 409, field: "username" };

  const player: Player = {
    id: randomUUID(),
    email: data.email,
    username: data.username,
    emailVerifiedAt: null,
    displayName: data.username,
    passwordHash: await hashPassword(data.password),
    consentVersion: CONSENT_VERSION,
    consentAt: now,
    createdAt: now,
    deletedAt: null,
  };
  try {
    await db.insert(players).values(player);
  } catch {
    // Course sur une contrainte d'unicité : on redemande laquelle.
    return { status: 409, field: (await isUsernameTaken(db, data.username)) ? "username" : "email" };
  }
  // Les abonnements anonymes de la même adresse ne sont PAS rattachés : l'adresse du compte n'est pas vérifiée, un
  // compte créé avec l'adresse d'un tiers ne doit ni voir ni supprimer ses abonnements.
  return { status: 201, player };
}

export type AuthResult =
  | { status: 200; player: Player }
  | { status: 400 | 401 }
  | { status: 429; retryAfter: number };

/**
 * Vérification identifiant (e-mail OU pseudo) + mot de passe, partagée par le web, l'API v1 et l'API interne des jeux
 * (même rate limiting par identifiant). Un hash à l'ancien format (scrypt d'Ascendrya) est réécrit en argon2id après succès.
 */
export async function checkPlayerCredentials(
  db: Db,
  login: string,
  password: string,
  ip: string | null,
  now = new Date(),
): Promise<AuthResult> {
  const keys = loginKeys(login, ip);
  const retryAfter = await retryAfterSeconds(db, keys, now);
  if (retryAfter > 0) return { status: 429, retryAfter };

  const row = await findPlayerByLogin(db, login);
  const player = row && !row.deletedAt ? row : undefined;
  let ok = false;
  if (player) ok = await verifyPassword(player.passwordHash, password);
  else await verifyDummy(password);

  if (!player || !ok) {
    await recordFailure(db, keys, now);
    return { status: 401 };
  }
  await clearFailures(db, [keys[0]!]);
  if (needsRehash(player.passwordHash)) {
    const passwordHash = await hashPassword(password);
    // Condition sur l'ancien hash : une modification concurrente du mot de passe n'est pas écrasée.
    await db
      .update(players)
      .set({ passwordHash })
      .where(and(eq(players.id, player.id), eq(players.passwordHash, player.passwordHash)));
    return { status: 200, player: { ...player, passwordHash } };
  }
  return { status: 200, player };
}

/** Connexion web et API v1 : `{ login, password }` validé par zod. */
export async function authenticatePlayer(db: Db, input: unknown, ip: string | null, now = new Date()): Promise<AuthResult> {
  const parsed = playerLoginSchema.safeParse(input);
  if (!parsed.success) return { status: 400 };
  return checkPlayerCredentials(db, parsed.data.login, parsed.data.password, ip, now);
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
  const links = await db.select().from(playerLinks).where(eq(playerLinks.playerId, playerId));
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
  const conversations = await db
    .select()
    .from(agentConversations)
    .where(eq(agentConversations.playerId, playerId))
    .orderBy(asc(agentConversations.createdAt));
  const chatMessages = conversations.length
    ? await db
        .select()
        .from(agentMessages)
        .where(inArray(agentMessages.conversationId, conversations.map((c) => c.id)))
        .orderBy(asc(agentMessages.createdAt))
    : [];
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  const onboarding = await exportOnboarding(db, playerId);
  return {
    exported_at: now.toISOString(),
    player: {
      id: player.id,
      email: player.email,
      username: player.username,
      email_verified_at: iso(player.emailVerifiedAt),
      display_name: player.displayName,
      consent_version: player.consentVersion,
      consent_at: iso(player.consentAt),
      created_at: iso(player.createdAt),
    },
    // Comptes des jeux du studio rattachés au compte unique (identifiant propre à chaque jeu).
    game_accounts: links.map((l) => ({ game: l.gameSlug, external_id: l.externalId, linked_at: iso(l.createdAt) })),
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
    // Conversations avec les assistants IA du site (messages, avis, dates ; ni jetons ni coûts).
    agent_conversations: conversations.map((c) => ({
      agent: c.agent,
      lang: c.lang,
      created_at: iso(c.createdAt),
      updated_at: iso(c.updatedAt),
      messages: chatMessages
        .filter((m) => m.conversationId === c.id)
        .map((m) => ({ role: m.role, content: m.content, feedback: m.feedback, created_at: iso(m.createdAt) })),
    })),
    // Visites guidées (chapitre 3) : progression, et date du dernier « Quoi de neuf » vu.
    onboarding_tours: onboarding.tours,
    onboarding_seen: onboarding.seen,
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

/** 502 : un jeu lié n'a pas pu supprimer ses données ; rien n'a été supprimé côté Kalyos. */
export type DeleteResult = { status: 204 | 400 | 401 } | { status: 429; retryAfter: number } | { status: 502; game: string };

/**
 * Suppression du compte, confirmée par le mot de passe. D'abord les jeux liés (compte unique) suppriment leurs données :
 * si l'un échoue, rien n'est supprimé. Puis jetons d'API, sessions, abonnements newsletter (rattachés par player_id), liens
 * de jeux et la ligne du joueur elle-même. Rien n'est conservé.
 */
export async function deletePlayerAccount(
  db: Db,
  playerId: string,
  password: unknown,
  now = new Date(),
  deps: GameNotifierDeps = {},
): Promise<DeleteResult> {
  if (typeof password !== "string" || !password || password.length > 256) return { status: 400 };
  const key = `player-delete:${playerId}`;
  const retryAfter = await retryAfterSeconds(db, [key], now);
  if (retryAfter > 0) return { status: 429, retryAfter };

  const [player] = await db.select().from(players).where(eq(players.id, playerId)).limit(1);
  if (!player || !(await verifyPassword(player.passwordHash, password))) {
    await recordFailure(db, [key], now);
    return { status: 401 };
  }
  // Jeux liés d'abord : un échec arrête tout (le joueur garde son compte et peut réessayer).
  const links = await db.select().from(playerLinks).where(eq(playerLinks.playerId, playerId));
  for (const link of links) {
    if (!(await notifyGameOfDeletion(link.gameSlug, playerId, deps))) return { status: 502, game: link.gameSlug };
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
    for (const login of [player.email, player.username]) {
      if (login) await tx.delete(loginAttempts).where(eq(loginAttempts.key, loginKey(login)));
    }
    // Conversations avec les agents IA : actions en attente, messages, puis conversations (en plus de la cascade).
    const convIds = tx.select({ id: agentConversations.id }).from(agentConversations).where(eq(agentConversations.playerId, playerId));
    await tx.delete(agentPendingActions).where(inArray(agentPendingActions.conversationId, convIds));
    await tx.delete(agentMessages).where(inArray(agentMessages.conversationId, convIds));
    await tx.delete(agentConversations).where(eq(agentConversations.playerId, playerId));
    await tx.delete(subscriptions).where(eq(subscriptions.playerId, playerId));
    await tx.delete(playerLinks).where(eq(playerLinks.playerId, playerId));
    await tx.delete(onboardingProgress).where(eq(onboardingProgress.playerId, playerId));
    await tx.delete(onboardingSeen).where(eq(onboardingSeen.playerId, playerId));
    await tx.delete(players).where(eq(players.id, playerId));
  });
  await clearFailures(db, [key]);
  return { status: 204 };
}
