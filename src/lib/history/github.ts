import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, type GithubAudit, type HistoryVia } from "@/db/schema";
import { disableLinksForRepo, importAudit } from "@/lib/github-audit/import";
import { recordAudit, type RecordAuditInput } from "@/lib/github-audit/store";
import { setMemberGithub, setOwnGithubPublic } from "@/lib/github-members/store";
import { recordChange, SYSTEM_ACTORS, type HistoryActor } from "./index";
import { loadResource } from "./snapshots";
import { historized } from "./track";

/**
 * Écritures du chantier « liens GitHub » avec leur entrée d'historique, dans la même transaction.
 * Le dépôt est public et la page d'historique affiche `after` : une entrée d'audit ne contient JAMAIS le rapport, les
 * détails des motifs, les chemins de fichiers ni les extraits de secrets, seulement le repo, le verdict et les codes.
 */

export interface HistoryCtx {
  actor: HistoryActor;
  via?: HistoryVia;
}

/** Contexte des audits automatiques déclenchés par le webhook GitHub. */
export const WEBHOOK_CTX: HistoryCtx = { actor: SYSTEM_ACTORS.github, via: "webhook" };

const asTx = (tx: unknown) => tx as Db;

/** Profil GitHub d'un membre renseigné ou effacé (entrée « account »). */
export function setMemberGithubWithHistory(db: Db, ctx: HistoryCtx, userId: string, value: { login: string; verifiedAt: Date } | null) {
  return historized(db, { ...ctx, type: "account", id: userId }, (tx) => setMemberGithub(tx, userId, value));
}

/** Accord d'affichage du membre sur son propre compte (entrée « account »). */
export function setOwnGithubPublicWithHistory(db: Db, ctx: HistoryCtx, userId: string, visible: boolean) {
  return historized(db, { ...ctx, type: "account", id: userId }, (tx) => setOwnGithubPublic(tx, userId, visible));
}

/** Désactive le lien public des jeux liés au repo : une entrée « github_link » par jeu touché. Retourne leur nombre. */
export async function disableLinksForRepoWithHistory(db: Db, ctx: HistoryCtx, repo: string, now = new Date()): Promise<number> {
  return db.transaction(async (rawTx) => {
    const tx = asTx(rawTx);
    const affected = await tx
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.githubLinkPublic, true), sql`lower(${games.githubRepo}) = ${repo.trim().toLowerCase()}`));
    const befores = new Map<string, Awaited<ReturnType<typeof loadResource>>>();
    for (const g of affected) befores.set(g.id, await loadResource(tx, "github_link", g.id));
    const count = await disableLinksForRepo(tx, repo, now);
    for (const g of affected) {
      const before = befores.get(g.id) ?? null;
      const after = await loadResource(tx, "github_link", g.id);
      if (!before || !after) continue;
      await recordChange(
        tx,
        { actor: ctx.actor, via: ctx.via, action: "update", resource: { type: "github_link", id: g.id, label: after.label }, before: before.snapshot, after: after.snapshot },
        now,
      );
    }
    return count;
  });
}

/** Entrée « github_audit » : repo, verdict et codes de motifs uniquement. */
async function recordAuditEntry(tx: Db, ctx: HistoryCtx, action: "create" | "import", audit: GithubAudit, now: Date) {
  const reasonCodes = (() => {
    try {
      const v: unknown = JSON.parse(audit.reasons);
      return Array.isArray(v) ? v.flatMap((r) => (r && typeof r === "object" && typeof (r as { code?: unknown }).code === "string" ? [(r as { code: string }).code] : [])) : [];
    } catch {
      return [];
    }
  })();
  await recordChange(
    tx,
    {
      actor: ctx.actor,
      via: ctx.via,
      action,
      resource: { type: "github_audit", id: audit.id, label: audit.repo },
      after: { repo: audit.repo, verdict: audit.verdict, reasonCodes },
    },
    now,
  );
}

/** Rapport d'audit importé depuis l'admin (entrée « github_audit », action « import »). */
export function importAuditWithHistory(
  db: Db,
  ctx: HistoryCtx,
  json: string,
  userId: string | null,
  opts: { orqeaCardUrl?: string | null } = {},
  now = new Date(),
): Promise<GithubAudit> {
  return db.transaction(async (rawTx) => {
    const tx = asTx(rawTx);
    const audit = await importAudit(tx, json, userId, opts, now);
    await recordAuditEntry(tx, ctx, "import", audit, now);
    return audit;
  });
}

/** Audit automatique de release enregistré (entrée « github_audit », action « create ») et, en cas de refus, liens désactivés. */
export function recordAutoAuditWithHistory(
  db: Db,
  ctx: HistoryCtx,
  input: RecordAuditInput,
  now: Date,
): Promise<{ audit: GithubAudit; disabledGames: number }> {
  return db.transaction(async (rawTx) => {
    const tx = asTx(rawTx);
    const audit = await recordAudit(tx, input, now);
    await recordAuditEntry(tx, ctx, "create", audit, now);
    const disabledGames = input.verdict === "refuse" ? await disableLinksForRepoWithHistory(tx, ctx, input.repo, now) : 0;
    return { audit, disabledGames };
  });
}
