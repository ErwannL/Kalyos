import { eq, inArray, lt, notExists } from "drizzle-orm";
import type { Db } from "@/db/client";
import { crashGroups, crashReports } from "@/db/schema";
import { NotFoundError } from "@/lib/content/errors";
import { recordAudit } from "@/lib/audit";
import type { MediaStorage } from "@/lib/media/storage";

export const DEFAULT_CRASH_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 500;

/** Rétention en jours (`CRASH_RETENTION_DAYS`, défaut 90). Toute valeur absente ou invalide retombe sur le défaut. */
export function crashRetentionDays(raw = process.env.CRASH_RETENTION_DAYS): number {
  const n = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 3650 ? n : DEFAULT_CRASH_RETENTION_DAYS;
}

export interface CrashPurgeResult {
  reports: number;
  archives: number;
  groups: number;
  /** Archives dont la suppression a échoué : leur rapport est conservé et sera retenté à la prochaine purge. */
  failedArchives: number;
}

/** Supprime les archives d'une liste de rapports. Retourne les ids dont l'archive est partie (ou absente) et le nombre de suppressions réelles. */
async function deleteArchives(
  storage: MediaStorage | null,
  rows: { id: string; storageKey: string | null }[],
): Promise<{ okIds: string[]; deleted: number; failed: number }> {
  const okIds: string[] = [];
  let deleted = 0;
  let failed = 0;
  for (const r of rows) {
    if (!r.storageKey) {
      okIds.push(r.id);
      continue;
    }
    if (!storage) {
      // Pas de store configuré : la clé ne peut pas être effacée ici, on garde le rapport plutôt que d'orpheliner l'archive.
      failed++;
      continue;
    }
    try {
      await storage.delete(r.storageKey);
      okIds.push(r.id);
      deleted++;
    } catch {
      failed++;
    }
  }
  return { okIds, deleted, failed };
}

/** Supprime les groupes qui n'ont plus aucun rapport. */
async function deleteEmptyGroups(db: Db): Promise<number> {
  const res = await db
    .delete(crashGroups)
    .where(notExists(db.select({ one: crashReports.id }).from(crashReports).where(eq(crashReports.groupId, crashGroups.id))))
    .returning({ id: crashGroups.id });
  return res.length;
}

/**
 * Purge de rétention : rapports reçus avant `now - retentionDays`, leurs archives, puis les groupes devenus vides.
 * Un rapport dont l'archive n'a pas pu être supprimée est conservé (retenté au prochain passage).
 */
export async function purgeExpiredCrashReports(
  db: Db,
  storage: MediaStorage | null,
  now = new Date(),
  retentionDays = crashRetentionDays(),
): Promise<CrashPurgeResult> {
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
  const out: CrashPurgeResult = { reports: 0, archives: 0, groups: 0, failedArchives: 0 };
  const skipped = new Set<string>();
  for (;;) {
    const rows = (
      await db
        .select({ id: crashReports.id, storageKey: crashReports.storageKey })
        .from(crashReports)
        .where(lt(crashReports.receivedAt, cutoff))
        .orderBy(crashReports.receivedAt)
        .limit(BATCH + skipped.size)
    ).filter((r) => !skipped.has(r.id));
    if (rows.length === 0) break;
    const { okIds, deleted, failed } = await deleteArchives(storage, rows);
    for (const r of rows) if (!okIds.includes(r.id)) skipped.add(r.id);
    out.archives += deleted;
    out.failedArchives += failed;
    if (okIds.length === 0) break;
    await db.delete(crashReports).where(inArray(crashReports.id, okIds));
    out.reports += okIds.length;
  }
  out.groups = await deleteEmptyGroups(db);
  return out;
}

/** Suppression manuelle d'un groupe (owner) : archives, rapports, puis le groupe. Journalisée. Lève si une archive ne peut pas être effacée. */
export async function deleteCrashGroup(
  db: Db,
  storage: MediaStorage | null,
  groupId: string,
  userId: string,
): Promise<{ reports: number; archives: number }> {
  const [group] = await db.select({ id: crashGroups.id }).from(crashGroups).where(eq(crashGroups.id, groupId)).limit(1);
  if (!group) throw new NotFoundError("Groupe de crashs");
  const rows = await db
    .select({ id: crashReports.id, storageKey: crashReports.storageKey })
    .from(crashReports)
    .where(eq(crashReports.groupId, groupId));
  const { deleted, failed } = await deleteArchives(storage, rows);
  if (failed > 0) throw new Error("Suppression des archives impossible : groupe conservé.");
  await db.delete(crashReports).where(eq(crashReports.groupId, groupId));
  await db.delete(crashGroups).where(eq(crashGroups.id, groupId));
  await recordAudit(db, { userId, action: "delete_crash_group", target: `crash_group:${groupId}`, rowCount: rows.length });
  return { reports: rows.length, archives: deleted };
}
