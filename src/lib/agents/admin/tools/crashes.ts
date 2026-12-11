import { and, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { CRASH_STATUSES, crashGroups, crashReports, games } from "@/db/schema";
import type { Source } from "@/lib/agents/core/protocol";
import { periodInput, resolvePeriod } from "../period";
import { adminTool, requireStaff } from "../spec";
import { findGame, gameNotFound } from "./common";

/** Compare deux versions « naturellement » : 1.10 > 1.9, 1.2.0 = 1.2, « v1.3 » = « 1.3 ». */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.trim().replace(/^v/i, "").split(/[.\-+_ ]/).map((p) => (/^\d+$/.test(p) ? Number(p) : p));
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x).localeCompare(String(y));
  }
  return 0;
}

/**
 * getCrashReports : « Quels crashs sont apparus depuis la version 1.2 ? ». Un groupe est « apparu depuis X » si aucun de
 * ses rapports ne vient d'une version antérieure à X. Ne renvoie jamais de pile complète ni de donnée de joueur.
 */
export const getCrashReports = adminTool({
  name: "getCrashReports",
  description:
    "Crashs regroupés (même signature) d'un jeu : titre, statut, nombre de rapports, versions touchées, première version où le crash apparaît. " +
    "sinceVersion : seulement les crashs apparus à partir de cette version (absents des versions antérieures). version : seulement les crashs vus dans cette version. " +
    "Période facultative sur la date de réception des rapports.",
  input: z.object({
    game: z.string().trim().min(1).max(80).optional().describe("Nom ou slug du jeu ; tous les jeux si absent."),
    sinceVersion: z.string().trim().min(1).max(40).optional(),
    version: z.string().trim().min(1).max(40).optional(),
    status: z.enum(CRASH_STATUSES).optional().describe("nouveau, en-cours, résolu, ignoré"),
    ...periodInput,
    limit: z.number().int().min(1).max(20).default(10),
  }),
  access: "staff",
  async run(input, ctx) {
    requireStaff(ctx);
    let gameId: string | undefined;
    let gameName = "tous les jeux";
    if (input.game) {
      const r = await findGame(ctx.db, input.game);
      if (!r.game) return gameNotFound(input.game, r.candidates);
      gameId = r.game.id;
      gameName = r.game.name;
    }
    const period = resolvePeriod(input, ctx.now, "all");
    const conds: SQL[] = [];
    if (gameId) conds.push(eq(crashReports.gameId, gameId));
    if (period.from) conds.push(gte(crashReports.receivedAt, period.from));
    if (period.to) conds.push(lt(crashReports.receivedAt, period.to));
    const perVersion = await ctx.db
      .select({ groupId: crashReports.groupId, version: crashReports.appVersion, reports: sql<number>`count(*)`.mapWith(Number) })
      .from(crashReports)
      .where(conds.length ? and(...conds) : undefined)
      .groupBy(crashReports.groupId, crashReports.appVersion);
    const byGroup = new Map<string, Map<string, number>>();
    for (const r of perVersion) {
      const m = byGroup.get(r.groupId) ?? new Map<string, number>();
      m.set(r.version, r.reports);
      byGroup.set(r.groupId, m);
    }
    const groupConds: SQL[] = [];
    if (gameId) groupConds.push(eq(crashGroups.gameId, gameId));
    if (input.status) groupConds.push(eq(crashGroups.status, input.status));
    const groups = await ctx.db
      .select({ id: crashGroups.id, title: crashGroups.title, crashType: crashGroups.crashType, status: crashGroups.status, lastSeenAt: crashGroups.lastSeenAt, gameName: games.name })
      .from(crashGroups)
      .innerJoin(games, eq(games.id, crashGroups.gameId))
      .where(groupConds.length ? and(...groupConds) : undefined);

    const rows = groups
      .map((g) => {
        const versions = [...(byGroup.get(g.id)?.entries() ?? [])].sort((a, b) => compareVersions(a[0], b[0]));
        return { ...g, versions, reports: versions.reduce((s, [, n]) => s + n, 0), firstVersion: versions[0]?.[0] ?? null };
      })
      .filter((g) => g.reports > 0)
      .filter((g) => !input.version || g.versions.some(([v]) => compareVersions(v, input.version!) === 0))
      .filter((g) => !input.sinceVersion || (g.firstVersion !== null && compareVersions(g.firstVersion, input.sinceVersion) >= 0))
      .sort((a, b) => b.reports - a.reports || b.lastSeenAt.getTime() - a.lastSeenAt.getTime());

    const shown = rows.slice(0, input.limit);
    const sources: Source[] = shown.map((g) => ({ kind: "crash", title: `Crash : ${g.title}`.slice(0, 120), url: `/admin/crashs/${g.id}`, ref: g.id, updatedAt: g.lastSeenAt.toISOString() }));
    return {
      data: {
        game: gameName,
        period: period.label,
        filter: { sinceVersion: input.sinceVersion ?? null, version: input.version ?? null, status: input.status ?? null },
        matchingGroups: rows.length,
        groups: shown.map((g) => ({
          title: g.title.slice(0, 160),
          game: g.gameName,
          crashType: g.crashType,
          status: g.status,
          reports: g.reports,
          firstVersion: g.firstVersion,
          versions: Object.fromEntries(g.versions),
          lastSeenAt: g.lastSeenAt.toISOString(),
        })),
      },
      sources: sources.length ? sources : [{ kind: "crash", title: "Crashs", url: "/admin/crashs" }],
    };
  },
});
