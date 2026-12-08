import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, releases, type Game, type Release } from "@/db/schema";
import type { ReleaseValues } from "./schemas";

/** Insère ou met à jour une release (idempotent sur github_release_id). */
export async function upsertRelease(db: Db, gameId: string, v: ReleaseValues, now = new Date()): Promise<void> {
  const set = {
    gameId,
    tag: v.tag,
    name: v.name,
    bodyMarkdown: v.bodyMarkdown,
    htmlUrl: v.htmlUrl,
    publishedAt: v.publishedAt,
    prerelease: v.prerelease,
  };
  await db
    .insert(releases)
    .values({ id: randomUUID(), githubReleaseId: v.githubReleaseId, createdAt: now, ...set })
    .onConflictDoUpdate({ target: releases.githubReleaseId, set });
}

export async function deleteReleaseByGithubId(db: Db, gameId: string, githubReleaseId: number): Promise<number> {
  const rows = await db
    .delete(releases)
    .where(and(eq(releases.gameId, gameId), eq(releases.githubReleaseId, githubReleaseId)))
    .returning({ id: releases.id });
  return rows.length;
}

/** Jeu lié au repo `owner/name` (insensible à la casse). */
export async function findGameByRepo(db: Db, fullName: string): Promise<Game | null> {
  const [g] = await db
    .select()
    .from(games)
    .where(sql`lower(${games.githubRepo}) = lower(${fullName})`)
    .limit(1);
  return g ?? null;
}

export async function listReleases(db: Db, gameId: string, limit = 10): Promise<Release[]> {
  return db.select().from(releases).where(eq(releases.gameId, gameId)).orderBy(desc(releases.publishedAt)).limit(limit);
}
