import { z } from "zod";
import { GITHUB_AUDIT_VERDICTS } from "@/db/schema";
import type { Source } from "@/lib/agents/core/protocol";
import { listGithubAudits } from "@/lib/github-audit";
import { adminTool, requireStaff, short } from "../spec";

/**
 * getGithubAudits : « Quels repos ont un audit refusé ? ». Verdict, date, déclencheur et motifs (codes et courte explication)
 * des audits de repos GitHub (chapitre 2). Jamais le rapport complet : il reste dans l'admin (Liens GitHub).
 */
export const getGithubAudits = adminTool({
  name: "getGithubAudits",
  description:
    "Audits des repos GitHub liés aux jeux : verdict (accepte, refuse…), date, déclencheur, motifs (code + courte explication) et lien vers l'audit dans l'admin. " +
    "latestOnly (par défaut) : seulement le dernier audit de chaque repo. Le rapport détaillé n'est jamais renvoyé.",
  input: z.object({
    repo: z.string().trim().min(3).max(140).optional().describe("owner/nom du repo ; tous les repos si absent."),
    verdict: z.enum(GITHUB_AUDIT_VERDICTS).optional(),
    latestOnly: z.boolean().default(true),
    limit: z.number().int().min(1).max(30).default(15),
  }),
  access: "staff",
  async run(input, ctx) {
    requireStaff(ctx);
    const all = await listGithubAudits(ctx.db, { repo: input.repo, verdict: input.verdict, latestOnly: input.latestOnly });
    const audits = all.slice(0, input.limit).map((a) => ({
      id: a.id,
      repo: a.repo,
      verdict: a.verdict,
      at: a.createdAt.toISOString(),
      trigger: a.trigger,
      commit: a.commitSha ? a.commitSha.slice(0, 7) : null,
      reasons: a.reasons.slice(0, 10).map((r) => ({ code: r.code, detail: short(r.detail, 160) })),
      adminUrl: `/admin/liens-github/${a.id}`,
    }));
    const sources: Source[] = audits.slice(0, 5).map((a) => ({ kind: "audit", title: `Audit ${a.repo} (${a.verdict})`, url: a.adminUrl }));
    return { data: { total: all.length, shown: audits.length, audits }, sources };
  },
});
