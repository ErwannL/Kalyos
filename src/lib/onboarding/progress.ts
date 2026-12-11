/**
 * Progression des visites et instantané « déjà vu », par compte (chapitre 3). Un compte est un joueur ou un membre du staff :
 * l'identité vient toujours de la session serveur, jamais du navigateur.
 */
import { createHash, randomUUID } from "node:crypto";
import { and, count, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  achievements,
  cloudSaves,
  onboardingProgress,
  onboardingSeen,
  playerAchievements,
  playerLinks,
  subscriptions,
  type OnboardingProgress,
  type Player,
  type TourKind,
} from "@/db/schema";
import { listLinkedGames } from "@/lib/players/tokens";
import type { ProgressUpdate } from "./types";
import type { PlayerFacts } from "./user-tour";
import { parseSnapshot, takeSnapshot, type Snapshot } from "./whats-new";
import type { StudioState } from "./state";

export type Subject = { kind: "player"; id: string } | { kind: "staff"; id: string };

const subjectWhere = <T extends typeof onboardingProgress | typeof onboardingSeen>(table: T, s: Subject) =>
  s.kind === "player" ? and(eq(table.playerId, s.id), isNull(table.userId)) : and(eq(table.userId, s.id), isNull(table.playerId));

const subjectColumns = (s: Subject) => (s.kind === "player" ? { playerId: s.id, userId: null } : { playerId: null, userId: s.id });

/** Empreinte de session stockée pour « une vérification du Quoi de neuf par connexion » (jamais l'identifiant de session lui-même). */
export const sessionKeyOf = (sessionId: string) => createHash("sha256").update(`onboarding:${sessionId}`).digest("hex");

export async function getProgress(db: Db, s: Subject, tour: TourKind): Promise<OnboardingProgress | null> {
  const [row] = await db
    .select()
    .from(onboardingProgress)
    .where(and(subjectWhere(onboardingProgress, s), eq(onboardingProgress.tour, tour)))
    .limit(1);
  return row ?? null;
}

export async function getAllProgress(db: Db, s: Subject): Promise<Partial<Record<TourKind, OnboardingProgress>>> {
  const rows = await db.select().from(onboardingProgress).where(subjectWhere(onboardingProgress, s));
  return Object.fromEntries(rows.map((r) => [r.tour, r]));
}

/**
 * Enregistre l'étape atteinte. Une visite terminée ou passée n'est jamais « rouverte » par une étape en retard (requêtes qui
 * se croisent) ; la relancer depuis « Aide » repart bien de zéro (statut in-progress sur l'étape 0).
 */
export async function saveProgress(db: Db, s: Subject, u: ProgressUpdate, now = new Date()): Promise<OnboardingProgress> {
  const prev = await getProgress(db, s, u.tour);
  const ended = u.status === "completed" || u.status === "skipped";
  const values = {
    status: u.status,
    stepId: u.stepId,
    stepIndex: u.stepIndex,
    stepCount: u.stepCount,
    device: u.device,
    updatedAt: now,
    completedAt: u.status === "completed" ? now : null,
  };
  if (!prev) {
    const [row] = await db
      .insert(onboardingProgress)
      .values({ id: randomUUID(), ...subjectColumns(s), tour: u.tour, startedAt: now, ...values })
      .onConflictDoNothing()
      .returning();
    return row ?? (await getProgress(db, s, u.tour))!;
  }
  const restarted = !ended && u.stepIndex === 0 && (prev.status === "completed" || prev.status === "skipped");
  const stale = !ended && !restarted && (prev.status === "completed" || prev.status === "skipped");
  if (stale) return prev;
  const [row] = await db
    .update(onboardingProgress)
    .set({ ...values, ...(restarted ? { startedAt: now } : {}) })
    .where(eq(onboardingProgress.id, prev.id))
    .returning();
  return row!;
}

export async function getSeen(db: Db, s: Subject): Promise<{ snapshot: Snapshot | null; sessionKey: string | null; exists: boolean }> {
  const [row] = await db.select().from(onboardingSeen).where(subjectWhere(onboardingSeen, s)).limit(1);
  return { snapshot: parseSnapshot(row?.snapshot), sessionKey: row?.sessionKey ?? null, exists: Boolean(row) };
}

/** Le compte a vu l'état actuel (fin de la visite, fin du « Quoi de neuf ») : nouvel instantané. */
export async function markSeen(db: Db, s: Subject, state: StudioState, sessionKey: string | null, now = new Date()) {
  const snapshot = JSON.stringify(takeSnapshot(state, now.getTime()));
  await upsertSeen(db, s, { snapshot, sessionKey, seenAt: now });
}

/** Vérification faite pour cette connexion, sans nouveauté : on garde l'instantané, on retient seulement la session. */
export async function markChecked(db: Db, s: Subject, sessionKey: string | null, state: StudioState, now = new Date()) {
  const seen = await getSeen(db, s);
  if (!seen.exists || !seen.snapshot) return markSeen(db, s, state, sessionKey, now);
  await db.update(onboardingSeen).set({ sessionKey }).where(subjectWhere(onboardingSeen, s));
}

async function upsertSeen(db: Db, s: Subject, v: { snapshot: string; sessionKey: string | null; seenAt: Date }) {
  const updated = await db.update(onboardingSeen).set(v).where(subjectWhere(onboardingSeen, s)).returning({ id: onboardingSeen.id });
  if (updated.length) return;
  await db
    .insert(onboardingSeen)
    .values({ id: randomUUID(), ...subjectColumns(s), ...v })
    .onConflictDoNothing();
}

/** Ce que la visite dit du compte joueur (ses propres données uniquement). */
export async function loadPlayerFacts(db: Db, player: Player): Promise<PlayerFacts> {
  const subs = await db.select({ gameId: subscriptions.gameId }).from(subscriptions).where(eq(subscriptions.playerId, player.id));
  const tokenGames = (await listLinkedGames(db, player.id)).map((g) => g.slug);
  const linkGames = (await db.select({ slug: playerLinks.gameSlug }).from(playerLinks).where(eq(playerLinks.playerId, player.id))).map(
    (l) => l.slug,
  );
  const [saves] = await db.select({ n: count() }).from(cloudSaves).where(eq(cloudSaves.playerId, player.id));
  const [unlocked] = await db
    .select({ n: count() })
    .from(playerAchievements)
    .innerJoin(achievements, eq(achievements.id, playerAchievements.achievementId))
    .where(eq(playerAchievements.playerId, player.id));
  return {
    hasUsername: Boolean(player.username),
    hasEmail: Boolean(player.email),
    subscriptions: subs.map((s) => s.gameId),
    linkedGames: new Set([...tokenGames, ...linkGames]).size,
    saves: saves?.n ?? 0,
    unlockedAchievements: unlocked?.n ?? 0,
  };
}

/**
 * Export RGPD de l'onboarding : progression des visites, et date du dernier « déjà vu » (l'instantané lui-même ne contient
 * que des données publiques du studio : jeux, statuts, dates de release).
 */
export async function exportOnboarding(db: Db, playerId: string) {
  const rows = await db.select().from(onboardingProgress).where(eq(onboardingProgress.playerId, playerId));
  const seen = await db.select().from(onboardingSeen).where(eq(onboardingSeen.playerId, playerId));
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return {
    tours: rows.map((r) => ({
      tour: r.tour,
      status: r.status,
      step: r.stepId,
      device: r.device,
      started_at: iso(r.startedAt),
      updated_at: iso(r.updatedAt),
      completed_at: iso(r.completedAt),
    })),
    seen: seen.map((s) => ({ seen_at: iso(s.seenAt) })),
  };
}
