import type { Db } from "@/db/client";
import { games } from "@/db/schema";
import { eq } from "drizzle-orm";
import { subscriptionCounts, type SubscriptionCount } from "@/lib/subscriptions/queries";
import { AscendryaError, getAscendryaClient, type AscendryaClient, type PreregLang } from "@/lib/ascendrya/client";
import {
  activePlayers,
  crashesByVersion,
  newPlayersByDay,
  releaseStatuses,
  topOpenCrashGroups,
  type ActivePlayers,
  type CrashesByVersion,
  type ReleaseStatus,
  type TopCrashGroup,
} from "./queries";

export type Block<T> = { ok: true; data: T } | { ok: false; error: string };

/** Isole une source : une erreur devient un bloc en échec, sans empêcher les autres. */
export async function isolate<T>(label: string, fn: () => Promise<T>): Promise<Block<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    console.error(`Tableau de bord : source « ${label} » en erreur`, e instanceof Error ? e.name : "inconnue");
    return { ok: false, error: `${label} indisponible.` };
  }
}

export type Preregistrations =
  | { state: "ok"; total: number; last7d: number; byLang: Record<PreregLang, number> }
  | { state: "not_configured" }
  | { state: "not_applicable" }
  | { state: "error"; message: string };

export const ASCENDRYA_SLUG = "ascendrya";

/** Préinscriptions Ascendrya ; sans objet quand un autre jeu est filtré. */
export async function loadPreregistrations(gameSlug: string | undefined, client: Pick<AscendryaClient, "stats" | "preregistrations">): Promise<Preregistrations> {
  if (gameSlug && gameSlug !== ASCENDRYA_SLUG) return { state: "not_applicable" };
  try {
    const [stats, prereg] = await Promise.all([client.stats(), client.preregistrations({ limit: 1 })]);
    return { state: "ok", total: stats.preregistrations, last7d: stats.preregistrations7d, byLang: prereg.byLang };
  } catch (e) {
    if (e instanceof AscendryaError && e.code === "not_configured") return { state: "not_configured" };
    console.error("Tableau de bord : Ascendrya en erreur", e instanceof Error ? e.name : "inconnue");
    return { state: "error", message: "Ascendrya est indisponible." };
  }
}

export interface Dashboard {
  generatedAt: Date;
  game: { id: string; slug: string; name: string } | null;
  players: Block<{ active: ActivePlayers; newByDay: { day: string; count: number }[] }>;
  crashes: Block<{ byVersion: CrashesByVersion[]; top: TopCrashGroup[] }>;
  releases: Block<ReleaseStatus[]>;
  preregistrations: Preregistrations;
  subscriptions: Block<SubscriptionCount[]>;
}

export interface LoadOptions {
  gameSlug?: string;
  now?: Date;
  ascendrya?: Pick<AscendryaClient, "stats" | "preregistrations">;
}

export async function loadDashboard(db: Db, opts: LoadOptions = {}): Promise<Dashboard> {
  const now = opts.now ?? new Date();
  let game: Dashboard["game"] = null;
  if (opts.gameSlug) {
    const [g] = await db.select({ id: games.id, slug: games.slug, name: games.name }).from(games).where(eq(games.slug, opts.gameSlug)).limit(1);
    game = g ?? null; // slug inconnu : on ignore le filtre
  }
  const f = { gameId: game?.id, now };
  const [players, crashes, releases, preregistrations, subs] = await Promise.all([
    isolate("Joueurs", async () => {
      const [active, newByDay] = await Promise.all([activePlayers(db, f), newPlayersByDay(db, f)]);
      return { active, newByDay };
    }),
    isolate("Crashs", async () => {
      const [byVersion, top] = await Promise.all([crashesByVersion(db, f), topOpenCrashGroups(db, f)]);
      return { byVersion, top };
    }),
    isolate("Releases", () => releaseStatuses(db, f)),
    loadPreregistrations(game?.slug, opts.ascendrya ?? getAscendryaClient()),
    // Newsletter et préinscriptions Kalyos ; avec un jeu filtré, seulement ses préinscriptions.
    isolate("Abonnements", () => subscriptionCounts(db, game?.id)),
  ]);
  return { generatedAt: now, game, players, crashes, releases, preregistrations, subscriptions: subs };
}
