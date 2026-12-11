import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, type GithubAudit } from "@/db/schema";
import { auditImportSchema } from "./schemas";
import { AuditInputError, recordAudit } from "./store";

/** JSON d'audit -> enregistrement (déclencheur « manuel »). Lève AuditInputError si le JSON ou son contenu est invalide. */
export async function importAudit(
  db: Db,
  json: string,
  userId: string | null,
  opts: { orqeaCardUrl?: string | null } = {},
  now = new Date(),
): Promise<GithubAudit> {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new AuditInputError("JSON invalide.");
  }
  const parsed = auditImportSchema.safeParse(raw);
  if (!parsed.success) throw new AuditInputError(parsed.error.issues[0]?.message ?? "Rapport d'audit invalide.");
  const a = parsed.data;
  return recordAudit(
    db,
    {
      repo: a.repo,
      verdict: a.verdict,
      reasons: a.reasons,
      report: a.report,
      commitSha: a.commitSha ? a.commitSha.toLowerCase() : null,
      trigger: "manuel",
      orqeaCardUrl: opts.orqeaCardUrl ?? null,
      createdBy: userId,
    },
    now,
  );
}

/** Désactive le lien public des jeux liés à ce repo (insensible à la casse). Renvoie le nombre de jeux modifiés. */
export async function disableLinksForRepo(db: Db, repo: string, now = new Date()): Promise<number> {
  const rows = await db
    .update(games)
    .set({ githubLinkPublic: false, updatedAt: now })
    .where(and(eq(games.githubLinkPublic, true), sql`lower(${games.githubRepo}) = ${repo.trim().toLowerCase()}`))
    .returning({ id: games.id });
  return rows.length;
}
