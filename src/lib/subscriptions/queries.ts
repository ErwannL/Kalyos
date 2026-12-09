import { and, asc, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, subscriptions, type Locale } from "@/db/schema";
import { toCsv } from "./csv";

export interface SubscriptionCount {
  /** null = newsletter du studio. */
  gameId: string | null;
  label: string;
  confirmed: number;
  pending: number;
}

/** Comptes par newsletter / jeu (les jeux sans inscription n'apparaissent pas, sauf la newsletter toujours listée). */
export async function subscriptionCounts(db: Db, gameId?: string | "newsletter"): Promise<SubscriptionCount[]> {
  const where = gameId === "newsletter" ? isNull(subscriptions.gameId) : gameId ? eq(subscriptions.gameId, gameId) : undefined;
  const rows = await db
    .select({
      gameId: subscriptions.gameId,
      name: games.name,
      confirmed: sql<number>`count(${subscriptions.confirmedAt})`.mapWith(Number),
      pending: sql<number>`count(*) - count(${subscriptions.confirmedAt})`.mapWith(Number),
    })
    .from(subscriptions)
    .leftJoin(games, eq(games.id, subscriptions.gameId))
    .where(where)
    .groupBy(subscriptions.gameId, games.name)
    .orderBy(asc(games.name));
  const out: SubscriptionCount[] = rows.map((r) => ({
    gameId: r.gameId,
    label: r.gameId ? (r.name ?? "Jeu supprimé") : "Newsletter du studio",
    confirmed: r.confirmed,
    pending: r.pending,
  }));
  if (!gameId && !out.some((c) => c.gameId === null)) out.unshift({ gameId: null, label: "Newsletter du studio", confirmed: 0, pending: 0 });
  return out.sort((a, b) => (a.gameId === null ? -1 : b.gameId === null ? 1 : a.label.localeCompare(b.label)));
}

export const PAGE_SIZE = 50;

export interface SubscriptionRow {
  id: string;
  email: string;
  /** null = newsletter du studio. */
  gameId: string | null;
  label: string;
  /** Langue de l'inscription (celle des e-mails). */
  locale: Locale;
  confirmedAt: Date | null;
  createdAt: Date;
}

export async function listSubscriptions(db: Db, opts: { page: number; gameId?: string | "newsletter" }) {
  const cond: SQL | undefined =
    opts.gameId === "newsletter" ? isNull(subscriptions.gameId) : opts.gameId ? eq(subscriptions.gameId, opts.gameId) : undefined;
  const [{ total } = { total: 0 }] = await db
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(subscriptions)
    .where(cond);
  const rows = await db
    .select({
      id: subscriptions.id,
      email: subscriptions.email,
      gameName: games.name,
      gameId: subscriptions.gameId,
      locale: subscriptions.locale,
      confirmedAt: subscriptions.confirmedAt,
      createdAt: subscriptions.createdAt,
    })
    .from(subscriptions)
    .leftJoin(games, eq(games.id, subscriptions.gameId))
    .where(cond)
    .orderBy(desc(subscriptions.createdAt), asc(subscriptions.id))
    .limit(PAGE_SIZE)
    .offset((Math.max(1, opts.page) - 1) * PAGE_SIZE);
  const items: SubscriptionRow[] = rows.map((r) => ({
    id: r.id,
    email: r.email,
    gameId: r.gameId,
    locale: r.locale,
    label: r.gameId ? (r.gameName ?? "Jeu supprimé") : "Newsletter du studio",
    confirmedAt: r.confirmedAt,
    createdAt: r.createdAt,
  }));
  return { items, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Export CSV des abonnements CONFIRMÉS uniquement (les adresses en attente ne sont jamais exportées). */
export async function confirmedSubscriptionsCsv(db: Db): Promise<string> {
  return (await confirmedSubscriptionsExport(db)).csv;
}

/** Comme `confirmedSubscriptionsCsv`, avec le nombre de lignes exportées (pour le journal). */
export async function confirmedSubscriptionsExport(db: Db): Promise<{ csv: string; rowCount: number }> {
  const rows = await db
    .select({
      email: subscriptions.email,
      gameName: games.name,
      gameId: subscriptions.gameId,
      consentAt: subscriptions.consentAt,
      confirmedAt: subscriptions.confirmedAt,
      version: subscriptions.consentTextVersion,
    })
    .from(subscriptions)
    .leftJoin(games, eq(games.id, subscriptions.gameId))
    .where(and(isNotNull(subscriptions.confirmedAt)))
    .orderBy(asc(subscriptions.email));
  const csv = toCsv(
    ["email", "liste", "consentement", "confirmation", "version_texte"],
    rows.map((r) => [
      r.email,
      r.gameId ? (r.gameName ?? "") : "Newsletter du studio",
      r.consentAt.toISOString(),
      r.confirmedAt?.toISOString() ?? "",
      r.version,
    ]),
  );
  return { csv, rowCount: rows.length };
}

export async function deleteSubscription(db: Db, id: string): Promise<boolean> {
  const res = await db.delete(subscriptions).where(eq(subscriptions.id, id)).returning({ id: subscriptions.id });
  return res.length > 0;
}
