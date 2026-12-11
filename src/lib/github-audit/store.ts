import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { githubAudits, type GithubAudit, type GithubAuditTrigger, type GithubAuditVerdict } from "@/db/schema";
import { isValidRepo } from "@/lib/github/repo";
import { MAX_REPORT_LENGTH, parseReasons, reasonsSchema, type AuditReason } from "./schemas";

export class AuditInputError extends Error {}

export type RecordAuditInput = {
  repo: string;
  verdict: GithubAuditVerdict;
  reasons: AuditReason[];
  report: string;
  commitSha?: string | null;
  trigger: GithubAuditTrigger;
  orqeaCardUrl?: string | null;
  createdBy?: string | null;
};

function httpsOrNull(v: string | null | undefined): string | null {
  const s = v?.trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" && u.hostname && s.length <= 500) return u.href;
  } catch {
    /* tombe dans l'erreur ci-dessous */
  }
  throw new AuditInputError("Lien de carte Orqea invalide : une adresse https:// est attendue.");
}

/** Insertion seule (la table refuse UPDATE et DELETE). */
export async function recordAudit(db: Db, input: RecordAuditInput, now = new Date()): Promise<GithubAudit> {
  const repo = input.repo.trim();
  if (!isValidRepo(repo) || repo.length > 140) throw new AuditInputError("Repo GitHub invalide : format owner/nom attendu.");
  const reasons = reasonsSchema.safeParse(input.reasons);
  if (!reasons.success) throw new AuditInputError("Motifs d'audit invalides.");
  if (input.verdict === "accepte" && reasons.data.length > 0) throw new AuditInputError("Un audit accepté ne peut pas avoir de motif de refus.");
  if (input.verdict === "refuse" && reasons.data.length === 0) throw new AuditInputError("Un audit refusé doit avoir au moins un motif.");
  if (input.report.length > MAX_REPORT_LENGTH) throw new AuditInputError("Rapport trop long.");
  const [row] = await db
    .insert(githubAudits)
    .values({
      id: randomUUID(),
      repo,
      repoKey: repo.toLowerCase(),
      verdict: input.verdict,
      reasons: JSON.stringify(reasons.data),
      report: input.report,
      commitSha: input.commitSha ?? null,
      trigger: input.trigger,
      orqeaCardUrl: httpsOrNull(input.orqeaCardUrl),
      createdBy: input.createdBy ?? null,
      createdAt: now,
    })
    .returning();
  return row!;
}

const newestFirst = [desc(githubAudits.createdAt), desc(githubAudits.id)] as const;

export async function latestAudit(db: Db, repo: string): Promise<GithubAudit | null> {
  const [row] = await db
    .select()
    .from(githubAudits)
    .where(eq(githubAudits.repoKey, repo.trim().toLowerCase()))
    .orderBy(...newestFirst)
    .limit(1);
  return row ?? null;
}

export async function listAuditsForRepo(db: Db, repo: string): Promise<GithubAudit[]> {
  return db.select().from(githubAudits).where(eq(githubAudits.repoKey, repo.trim().toLowerCase())).orderBy(...newestFirst);
}

export async function getAudit(db: Db, id: string): Promise<GithubAudit | null> {
  const [row] = await db.select().from(githubAudits).where(eq(githubAudits.id, id)).limit(1);
  return row ?? null;
}

export type AuditWithReasons = Omit<GithubAudit, "reasons"> & { reasons: AuditReason[] };

export async function listGithubAudits(
  db: Db,
  opts: { verdict?: GithubAuditVerdict; repo?: string; latestOnly?: boolean } = {},
): Promise<AuditWithReasons[]> {
  const conds = [];
  if (opts.verdict && !opts.latestOnly) conds.push(eq(githubAudits.verdict, opts.verdict));
  if (opts.repo) conds.push(eq(githubAudits.repoKey, opts.repo.trim().toLowerCase()));
  const rows = await db
    .select()
    .from(githubAudits)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(...newestFirst);
  let list = rows;
  if (opts.latestOnly) {
    const seen = new Set<string>();
    list = rows.filter((r) => (seen.has(r.repoKey) ? false : (seen.add(r.repoKey), true)));
    if (opts.verdict) list = list.filter((r) => r.verdict === opts.verdict);
  }
  return list.map((r) => ({ ...r, reasons: parseReasons(r.reasons) }));
}
