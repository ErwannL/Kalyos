import { and, desc, eq, gte, inArray, isNull, max, notInArray, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { apiTokens, crashGroups, crashReports, games, playerSessions, players, releases } from "@/db/schema";

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WINDOW_DAYS = 30;

/** Début (UTC) du jour contenant `d`. */
export const startOfUtcDay = (d: Date): Date => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
export const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

/** Les 30 jours UTC se terminant au jour de `now` (inclus), du plus ancien au plus récent. */
export function lastDays(now: Date, n = WINDOW_DAYS): string[] {
  const today = startOfUtcDay(now).getTime();
  return Array.from({ length: n }, (_, i) => dayKey(new Date(today - (n - 1 - i) * DAY_MS)));
}

export interface DashboardFilter {
  /** Jeu filtré (id), sinon tous. */
  gameId?: string;
  now?: Date;
}

export interface ActivePlayers {
  d1: number;
  d7: number;
  d30: number;
  /** Par jour (30 j) : joueurs dont la dernière activité observée tombe ce jour-là. */
  lastActivityByDay: { day: string; count: number }[];
  /** Les sessions web n'étant pas liées à un jeu, elles sont ignorées quand un jeu est filtré. */
  sessionsIncluded: boolean;
}

/**
 * Joueurs actifs : activité = `api_tokens.last_used_at` (par jeu) ou création d'une session web (`player_sessions`).
 * Fenêtres glissantes 24 h / 7 j / 30 j, bornes incluses (`>= now - N jours`). Joueurs supprimés exclus.
 */
export async function activePlayers(db: Db, f: DashboardFilter = {}): Promise<ActivePlayers> {
  const now = f.now ?? new Date();
  const since30 = new Date(now.getTime() - 30 * DAY_MS);
  const tokenConds: SQL[] = [gte(apiTokens.lastUsedAt, since30), isNull(players.deletedAt)];
  if (f.gameId) tokenConds.push(eq(apiTokens.gameId, f.gameId));
  const tokenRows = await db
    .select({ playerId: apiTokens.playerId, last: max(apiTokens.lastUsedAt).mapWith(Number) })
    .from(apiTokens)
    .innerJoin(players, eq(players.id, apiTokens.playerId))
    .where(and(...tokenConds))
    .groupBy(apiTokens.playerId);
  const lastByPlayer = new Map<string, number>(tokenRows.map((r) => [r.playerId, r.last]));

  const sessionsIncluded = !f.gameId;
  if (sessionsIncluded) {
    const sessRows = await db
      .select({ playerId: playerSessions.playerId, last: max(playerSessions.createdAt).mapWith(Number) })
      .from(playerSessions)
      .innerJoin(players, eq(players.id, playerSessions.playerId))
      .where(and(gte(playerSessions.createdAt, since30), isNull(players.deletedAt)))
      .groupBy(playerSessions.playerId);
    for (const r of sessRows) lastByPlayer.set(r.playerId, Math.max(lastByPlayer.get(r.playerId) ?? 0, r.last));
  }

  const t = now.getTime();
  const within = (days: number) => [...lastByPlayer.values()].filter((v) => v >= t - days * DAY_MS && v <= t).length;
  const perDay = new Map<string, number>();
  for (const v of lastByPlayer.values()) {
    if (v > t) continue;
    const k = dayKey(new Date(v));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  return {
    d1: within(1),
    d7: within(7),
    d30: within(30),
    lastActivityByDay: lastDays(now).map((day) => ({ day, count: perDay.get(day) ?? 0 })),
    sessionsIncluded,
  };
}

/** Nouveaux joueurs par jour (UTC) sur 30 jours ; avec un jeu filtré : joueurs ayant un jeton pour ce jeu. */
export async function newPlayersByDay(db: Db, f: DashboardFilter = {}): Promise<{ day: string; count: number }[]> {
  const now = f.now ?? new Date();
  const days = lastDays(now);
  const start = new Date(`${days[0]}T00:00:00.000Z`);
  const conds: SQL[] = [gte(players.createdAt, start), isNull(players.deletedAt)];
  if (f.gameId) {
    conds.push(inArray(players.id, db.select({ id: apiTokens.playerId }).from(apiTokens).where(eq(apiTokens.gameId, f.gameId))));
  }
  const rows = await db.select({ createdAt: players.createdAt }).from(players).where(and(...conds));
  const perDay = new Map<string, number>();
  for (const r of rows) {
    if (r.createdAt.getTime() > now.getTime()) continue;
    const k = dayKey(r.createdAt);
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  return days.map((day) => ({ day, count: perDay.get(day) ?? 0 }));
}

export interface CrashesByVersion {
  gameName: string;
  appVersion: string;
  reports: number;
}

/** Rapports reçus sur 30 jours, par jeu et version. */
export async function crashesByVersion(db: Db, f: DashboardFilter = {}): Promise<CrashesByVersion[]> {
  const now = f.now ?? new Date();
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const conds: SQL[] = [gte(crashReports.receivedAt, since)];
  if (f.gameId) conds.push(eq(crashReports.gameId, f.gameId));
  return db
    .select({ gameName: games.name, appVersion: crashReports.appVersion, reports: sql<number>`count(*)`.mapWith(Number) })
    .from(crashReports)
    .innerJoin(games, eq(games.id, crashReports.gameId))
    .where(and(...conds))
    .groupBy(games.name, crashReports.appVersion)
    .orderBy(games.name, crashReports.appVersion);
}

export interface TopCrashGroup {
  id: string;
  title: string;
  gameName: string;
  status: string;
  count: number;
  lastSeenAt: Date;
}

/** Les 5 groupes encore ouverts (ni résolus ni ignorés) les plus fréquents. */
export async function topOpenCrashGroups(db: Db, f: DashboardFilter = {}, limit = 5): Promise<TopCrashGroup[]> {
  const conds: SQL[] = [notInArray(crashGroups.status, ["résolu", "ignoré"])];
  if (f.gameId) conds.push(eq(crashGroups.gameId, f.gameId));
  return db
    .select({
      id: crashGroups.id,
      title: crashGroups.title,
      gameName: games.name,
      status: crashGroups.status,
      count: crashGroups.count,
      lastSeenAt: crashGroups.lastSeenAt,
    })
    .from(crashGroups)
    .innerJoin(games, eq(games.id, crashGroups.gameId))
    .where(and(...conds))
    .orderBy(desc(crashGroups.count), desc(crashGroups.lastSeenAt), crashGroups.id)
    .limit(limit);
}

export interface ReleaseStatus {
  gameId: string;
  gameName: string;
  tag: string | null;
  publishedAt: Date | null;
  prerelease: boolean;
  htmlUrl: string | null;
}

/** Dernière release publiée par jeu (jeux sans release : champs nuls). */
export async function releaseStatuses(db: Db, f: DashboardFilter = {}): Promise<ReleaseStatus[]> {
  const gameRows = await db
    .select({ id: games.id, name: games.name })
    .from(games)
    .where(f.gameId ? eq(games.id, f.gameId) : undefined)
    .orderBy(games.sortOrder, games.name);
  const rel = await db
    .select()
    .from(releases)
    .where(f.gameId ? eq(releases.gameId, f.gameId) : undefined)
    .orderBy(desc(releases.publishedAt), desc(releases.id));
  const latest = new Map<string, (typeof rel)[number]>();
  for (const r of rel) if (!latest.has(r.gameId)) latest.set(r.gameId, r);
  return gameRows.map((g) => {
    const r = latest.get(g.id);
    return {
      gameId: g.id,
      gameName: g.name,
      tag: r?.tag ?? null,
      publishedAt: r?.publishedAt ?? null,
      prerelease: r?.prerelease ?? false,
      htmlUrl: r?.htmlUrl ?? null,
    };
  });
}


/** Nombre de rapports de crash reçus sur les `days` derniers jours (borne incluse). */
export async function crashCountSince(db: Db, f: DashboardFilter = {}, days = 7): Promise<number> {
  const now = f.now ?? new Date();
  const conds: SQL[] = [gte(crashReports.receivedAt, new Date(now.getTime() - days * DAY_MS))];
  if (f.gameId) conds.push(eq(crashReports.gameId, f.gameId));
  const [row] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(crashReports).where(and(...conds));
  return row?.n ?? 0;
}
