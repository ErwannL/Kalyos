import { and, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { CRASH_STATUSES, crashGroups, crashReports, games, type CrashGroup, type CrashReport, type CrashStatus } from "@/db/schema";
import { NotFoundError } from "@/lib/content/errors";

export const crashStatusSchema = z.enum(CRASH_STATUSES);
export const CRASH_SORTS = ["recent", "compteur"] as const;
export type CrashSort = (typeof CRASH_SORTS)[number];

export interface CrashFilters {
  gameId?: string;
  version?: string;
  status?: CrashStatus;
  sort?: CrashSort;
}

export type GroupRow = CrashGroup & { gameName: string; gameSlug: string };

export async function listCrashGroups(db: Db, f: CrashFilters = {}): Promise<GroupRow[]> {
  const conds: SQL[] = [];
  if (f.gameId) conds.push(eq(crashGroups.gameId, f.gameId));
  if (f.status) conds.push(eq(crashGroups.status, f.status));
  if (f.version) {
    conds.push(
      inArray(crashGroups.id, db.select({ id: crashReports.groupId }).from(crashReports).where(eq(crashReports.appVersion, f.version))),
    );
  }
  const rows = await db
    .select({ group: crashGroups, gameName: games.name, gameSlug: games.slug })
    .from(crashGroups)
    .innerJoin(games, eq(games.id, crashGroups.gameId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(
      ...(f.sort === "compteur"
        ? [desc(crashGroups.count), desc(crashGroups.lastSeenAt)]
        : [desc(crashGroups.lastSeenAt), desc(crashGroups.count)]),
    )
    .limit(200);
  return rows.map((r) => ({ ...r.group, gameName: r.gameName, gameSlug: r.gameSlug }));
}

export interface VersionCount {
  gameId: string;
  gameName: string;
  appVersion: string;
  reports: number;
  groups: number;
}

/** Comptes de rapports par jeu et par version (tous groupes confondus, ou ceux d'un seul groupe). */
export async function crashCountsByVersion(db: Db, f: { gameId?: string; groupId?: string } = {}): Promise<VersionCount[]> {
  const conds: SQL[] = [];
  if (f.gameId) conds.push(eq(crashReports.gameId, f.gameId));
  if (f.groupId) conds.push(eq(crashReports.groupId, f.groupId));
  return db
    .select({
      gameId: crashReports.gameId,
      gameName: games.name,
      appVersion: crashReports.appVersion,
      reports: count(),
      groups: sql<number>`count(distinct ${crashReports.groupId})`.mapWith(Number),
    })
    .from(crashReports)
    .innerJoin(games, eq(games.id, crashReports.gameId))
    .where(conds.length ? and(...conds) : undefined)
    .groupBy(crashReports.gameId, games.name, crashReports.appVersion)
    .orderBy(games.name, desc(crashReports.appVersion));
}

export async function getCrashGroup(db: Db, id: string): Promise<GroupRow | null> {
  const [r] = await db
    .select({ group: crashGroups, gameName: games.name, gameSlug: games.slug })
    .from(crashGroups)
    .innerJoin(games, eq(games.id, crashGroups.gameId))
    .where(eq(crashGroups.id, id))
    .limit(1);
  return r ? { ...r.group, gameName: r.gameName, gameSlug: r.gameSlug } : null;
}

export const recentCrashReports = (db: Db, groupId: string, limit = 20): Promise<CrashReport[]> =>
  db.select().from(crashReports).where(eq(crashReports.groupId, groupId)).orderBy(desc(crashReports.receivedAt)).limit(limit);

export async function getCrashReport(db: Db, id: string): Promise<CrashReport | null> {
  const [r] = await db.select().from(crashReports).where(eq(crashReports.id, id)).limit(1);
  return r ?? null;
}

export async function setCrashGroupStatus(db: Db, id: string, status: CrashStatus): Promise<void> {
  const rows = await db.update(crashGroups).set({ status }).where(eq(crashGroups.id, id)).returning({ id: crashGroups.id });
  if (rows.length === 0) throw new NotFoundError("Groupe de crashs");
}
