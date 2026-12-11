import { and, eq, gte, isNotNull, isNull, lt, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { crashReports, playerAchievements, achievements, players, subscriptions } from "@/db/schema";
import { activePlayers } from "@/lib/dashboard/queries";
import { getAscendryaClient, AscendryaError } from "@/lib/ascendrya/client";
import { ASCENDRYA_SLUG } from "@/lib/dashboard";
import type { Source } from "@/lib/agents/core/protocol";
import type { ToolResult } from "@/lib/agents/core/types";
import { daysOf, parisDayKey, periodInput, resolvePeriod, type ResolvedPeriod } from "../period";
import { adminTool, requireStaff } from "../spec";
import { findGame, gameNotFound, type GameRef } from "./common";

export const STAT_METRICS = ["preregistrations", "newsletter", "new_players", "active_players", "crash_reports", "achievements_unlocked"] as const;
export type StatMetric = (typeof STAT_METRICS)[number];

/** Au-delà, la série par jour n'est pas renvoyée (seulement le total). */
const MAX_SERIES_DAYS = 92;

export interface ChartCard {
  [key: string]: unknown;
  type: "chart";
  title: string;
  unit: string;
  period: string;
  points: Array<{ label: string; value: number }>;
}

/** Instants d'une colonne de date dans la période (comptés ensuite par jour de Paris). */
async function timestamps(db: Db, metric: StatMetric, p: ResolvedPeriod, game: GameRef | null): Promise<Date[]> {
  const range = <C extends typeof subscriptions.createdAt | typeof players.createdAt | typeof crashReports.receivedAt | typeof playerAchievements.unlockedAt>(c: C): SQL[] => [
    ...(p.from ? [gte(c, p.from)] : []),
    ...(p.to ? [lt(c, p.to)] : []),
  ];
  switch (metric) {
    case "preregistrations": {
      const conds = [...range(subscriptions.createdAt), isNotNull(subscriptions.gameId)];
      if (game) conds.push(eq(subscriptions.gameId, game.id));
      return (await db.select({ t: subscriptions.createdAt }).from(subscriptions).where(and(...conds))).map((r) => r.t);
    }
    case "newsletter":
      return (await db.select({ t: subscriptions.createdAt }).from(subscriptions).where(and(...range(subscriptions.createdAt), isNull(subscriptions.gameId)))).map((r) => r.t);
    case "new_players":
      return (await db.select({ t: players.createdAt }).from(players).where(and(...range(players.createdAt), isNull(players.deletedAt)))).map((r) => r.t);
    case "crash_reports": {
      const conds = range(crashReports.receivedAt);
      if (game) conds.push(eq(crashReports.gameId, game.id));
      return (await db.select({ t: crashReports.receivedAt }).from(crashReports).where(and(...conds))).map((r) => r.t);
    }
    case "achievements_unlocked": {
      const conds = range(playerAchievements.unlockedAt);
      if (game) conds.push(eq(achievements.gameId, game.id));
      return (
        await db
          .select({ t: playerAchievements.unlockedAt })
          .from(playerAchievements)
          .innerJoin(achievements, eq(achievements.id, playerAchievements.achievementId))
          .where(and(...conds))
      ).map((r) => r.t);
    }
    case "active_players":
      return [];
  }
}

const UNITS: Record<StatMetric, string> = {
  preregistrations: "préinscriptions",
  newsletter: "inscriptions à la newsletter",
  new_players: "nouveaux comptes joueurs",
  active_players: "joueurs actifs",
  crash_reports: "rapports de crash",
  achievements_unlocked: "succès débloqués",
};

/** Préinscriptions d'Ascendrya, tenues par son propre site (ascendrya.com) : total et 7 derniers jours seulement. */
async function ascendryaPreregistrations(): Promise<Record<string, unknown>> {
  try {
    const s = await getAscendryaClient().stats();
    return { state: "ok", total: s.preregistrations, last7Days: s.preregistrations7d, note: "Chiffres du site ascendrya.com : total et 7 derniers jours seulement, pas de détail par jour." };
  } catch (e) {
    if (e instanceof AscendryaError && e.code === "not_configured") return { state: "not_configured" };
    return { state: "unavailable" };
  }
}

/**
 * getStats : « Combien de préinscriptions hier, et sur 30 jours ? ». Chiffres agrégés uniquement (aucune donnée de joueur),
 * toujours avec leur période. Renvoie aussi une carte « chart » (mini-graphique) pour l'interface.
 */
export const getStats = adminTool({
  name: "getStats",
  description:
    "Statistiques agrégées du studio sur une période (heure de Paris) : preregistrations (préinscriptions aux jeux, et chiffres d'Ascendrya), " +
    "newsletter, new_players (comptes joueurs créés), active_players (joueurs actifs 24 h / 7 j / 30 j, sans période), crash_reports, " +
    "achievements_unlocked. Donne un total et une série par jour. Pour « hier et sur 30 jours », appelle l'outil deux fois. " +
    "Annonce toujours la période exacte renvoyée (champ period).",
  input: z.object({
    metric: z.enum(STAT_METRICS),
    game: z.string().trim().min(1).max(80).optional().describe("Nom ou slug d'un jeu, pour preregistrations, crash_reports, achievements_unlocked."),
    ...periodInput,
  }),
  access: "staff",
  async run(input, ctx): Promise<ToolResult> {
    requireStaff(ctx);
    let game: GameRef | null = null;
    if (input.game) {
      const r = await findGame(ctx.db, input.game);
      if (!r.game) return gameNotFound(input.game, r.candidates);
      game = r.game;
    }
    const sources: Source[] = [{ kind: "stat", title: "Tableau de bord de l'admin", url: game ? `/admin?jeu=${encodeURIComponent(game.slug)}` : "/admin" }];

    if (input.metric === "active_players") {
      const a = await activePlayers(ctx.db, { gameId: game?.id, now: ctx.now });
      return {
        data: { metric: input.metric, game: game?.name ?? "tous les jeux", period: "fenêtres glissantes se terminant maintenant", last24h: a.d1, last7Days: a.d7, last30Days: a.d30 },
        sources,
      };
    }

    const period = resolvePeriod(input, ctx.now, "last_30_days");
    const times = await timestamps(ctx.db, input.metric, period, game);
    const byDay = new Map<string, number>();
    for (const t of times) byDay.set(parisDayKey(t), (byDay.get(parisDayKey(t)) ?? 0) + 1);
    const bounded = period.from && period.to ? { from: period.from, to: period.to } : null;
    const days = bounded ? daysOf(bounded, MAX_SERIES_DAYS + 1) : [];
    const series = bounded && days.length <= MAX_SERIES_DAYS ? days.map((d) => ({ day: d, value: byDay.get(d) ?? 0 })) : null;

    const data: Record<string, unknown> = {
      metric: input.metric,
      unit: UNITS[input.metric],
      game: game?.name ?? "tous les jeux",
      period: period.label,
      total: times.length,
      series,
    };
    if (input.metric === "preregistrations" && (!game || game.slug === ASCENDRYA_SLUG)) {
      data.ascendryaSite = await ascendryaPreregistrations();
      data.note = "total = préinscriptions faites sur Kalyos ; ascendryaSite = celles du site d'Ascendrya, comptées à part.";
    }
    const card: ChartCard | undefined =
      series && series.length > 1
        ? { type: "chart", title: `${UNITS[input.metric]} — ${game?.name ?? "tous les jeux"}`, unit: UNITS[input.metric], period: period.label, points: series.map((s) => ({ label: s.day.slice(5), value: s.value })) }
        : undefined;
    return { data, sources, card };
  },
});
