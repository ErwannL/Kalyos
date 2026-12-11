import type { Db } from "@/db/client";
import { runAutoAudit, type AutoAuditOptions, type AutoAuditSummary } from "@/lib/github-audit/auto";
import type { HistoryCtx } from "./github";

/** Audit automatique lancé par un membre du staff : l'entrée d'historique porte son nom (le webhook garde l'auteur « GitHub »). */
export function runAutoAuditWithHistory(db: Db, ctx: HistoryCtx, repo: string, opts: Omit<AutoAuditOptions, "history">): Promise<AutoAuditSummary> {
  return runAutoAudit(db, repo, { ...opts, history: ctx });
}
