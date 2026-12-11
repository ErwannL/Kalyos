import { z } from "zod";
import { GITHUB_AUDIT_REASONS, GITHUB_AUDIT_VERDICTS } from "@/db/schema";
import { isValidRepo } from "@/lib/github/repo";

export const MAX_REPORT_LENGTH = 200_000;

export const reasonSchema = z.object({
  code: z.enum(GITHUB_AUDIT_REASONS),
  detail: z.string().trim().min(1).max(500),
});
export const reasonsSchema = z.array(reasonSchema);
export type AuditReason = z.infer<typeof reasonSchema>;

/** Lecture tolérante de la colonne `reasons` : JSON invalide ou de forme inattendue -> []. */
export function parseReasons(json: string | null | undefined): AuditReason[] {
  if (!json) return [];
  try {
    const r = reasonsSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

const repoField = z.string().trim().max(140).refine(isValidRepo, "Repo GitHub invalide : format owner/nom attendu.");

/** Format JSON produit par nos audits. */
export const auditImportSchema = z.object({
  repo: repoField,
  auditedAt: z.iso.datetime({ offset: true }),
  commitSha: z.string().regex(/^[0-9a-f]{40}$/i, "Commit invalide : 40 caractères hexadécimaux attendus.").nullable(),
  verdict: z.enum(GITHUB_AUDIT_VERDICTS),
  urgent: z.boolean().optional(),
  reasons: reasonsSchema,
  toConfirm: z.array(z.string().max(1000)).max(100).optional(),
  report: z.string().max(MAX_REPORT_LENGTH, "Rapport trop long."),
});
export type AuditImport = z.infer<typeof auditImportSchema>;
