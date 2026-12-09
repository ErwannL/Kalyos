import { randomUUID } from "node:crypto";
import { desc, eq, lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditLog, users, type AuditAction, type Role } from "@/db/schema";

export const AUDIT_PAGE_SIZE = 50;
/** Rétention du journal : un an. */
export const AUDIT_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

/** Seules clés de filtre admises dans le journal : jamais d'e-mail ni de texte libre. */
const FILTER_KEYS = ["page", "lang", "jeu"] as const;
const FILTER_VALUE = /^[a-z0-9_-]{1,40}$/i;

export type AuditFilters = Partial<Record<(typeof FILTER_KEYS)[number], string | number>>;

/** Ne garde que les clés autorisées et les valeurs courtes sans caractère spécial (donc sans « @ »). */
export function sanitizeFilters(filters: AuditFilters = {}): string {
  const out: Record<string, string | number> = {};
  for (const k of FILTER_KEYS) {
    const v = filters[k];
    if (v === undefined || v === "") continue;
    if (typeof v === "number" ? Number.isInteger(v) && v >= 0 : FILTER_VALUE.test(v)) out[k] = v;
  }
  return JSON.stringify(out);
}

export async function recordAudit(
  db: Db,
  e: { userId: string; action: AuditAction; target: string; rowCount: number; filters?: AuditFilters },
  now = new Date(),
): Promise<void> {
  await db.insert(auditLog).values({
    id: randomUUID(),
    userId: e.userId,
    action: e.action,
    target: e.target,
    rowCount: Math.max(0, Math.trunc(e.rowCount)),
    filters: sanitizeFilters(e.filters),
    createdAt: now,
  });
}

/**
 * Consultation en clair des préinscriptions Ascendrya. Seul le propriétaire voit les adresses en clair :
 * la vue masquée (editor) n'est pas une consultation de données personnelles et n'est pas journalisée.
 * Retourne true si une entrée a été écrite.
 */
export async function recordAscendryaView(
  db: Db,
  user: { id: string; role: Role },
  v: { rowCount: number; page: number; lang?: string },
): Promise<boolean> {
  if (user.role !== "owner") return false;
  await recordAudit(db, {
    userId: user.id,
    action: "view_clear",
    target: "ascendrya_preregistrations",
    rowCount: v.rowCount,
    filters: { page: v.page, lang: v.lang },
  });
  return true;
}

/**
 * Consultation en clair de la liste des abonnés (`/admin/abonnements`) : même donnée que l'export CSV, donc même journal.
 * Seul le propriétaire voit les adresses en clair ; la vue masquée de l'editor n'est pas journalisée. Retourne true si une entrée a été écrite.
 */
export async function recordSubscriptionsView(
  db: Db,
  user: { id: string; role: Role },
  v: { rowCount: number; page: number; jeu?: string },
): Promise<boolean> {
  if (user.role !== "owner") return false;
  await recordAudit(db, {
    userId: user.id,
    action: "view_clear",
    target: "subscriptions_list",
    rowCount: v.rowCount,
    filters: { page: v.page, jeu: v.jeu },
  });
  return true;
}

export interface AuditRow {
  id: string;
  userName: string | null;
  action: AuditAction;
  target: string;
  rowCount: number;
  filters: Record<string, string | number>;
  createdAt: Date;
}

export async function listAudit(db: Db, page: number) {
  const [{ total } = { total: 0 }] = await db.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(auditLog);
  const rows = await db
    .select({
      id: auditLog.id,
      userName: users.name,
      action: auditLog.action,
      target: auditLog.target,
      rowCount: auditLog.rowCount,
      filters: auditLog.filters,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.userId))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(AUDIT_PAGE_SIZE)
    .offset((Math.max(1, page) - 1) * AUDIT_PAGE_SIZE);
  const items: AuditRow[] = rows.map((r) => {
    let filters: Record<string, string | number> = {};
    try {
      filters = JSON.parse(r.filters) as Record<string, string | number>;
    } catch {
      // Filtres illisibles : affichés comme vides.
    }
    return { ...r, filters };
  });
  return { items, total, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}

/** Supprime les entrées de plus d'un an. Retourne leur nombre. */
export async function purgeOldAudit(db: Db, now = new Date()): Promise<number> {
  const res = await db
    .delete(auditLog)
    .where(lt(auditLog.createdAt, new Date(now.getTime() - AUDIT_RETENTION_MS)))
    .returning({ id: auditLog.id });
  return res.length;
}
