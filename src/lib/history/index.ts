import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, isNull, lt, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  adminHistory,
  HISTORY_ACTIONS,
  HISTORY_RESOURCES,
  HISTORY_VIA,
  type HistoryAction,
  type HistoryResource,
  type HistoryVia,
} from "@/db/schema";

/**
 * Historique des modifications de l'admin (journal d'audit du chantier agent-admin).
 *
 * AJOUT SEUL : ce module n'exporte que l'ajout (`recordChange`) et la lecture. La base refuse elle-même toute
 * modification ou suppression (déclencheurs de la migration 0020_admin_history). Les données personnelles des joueurs et
 * des abonnés n'y entrent jamais (le journal ne peut pas être effacé) : les instantanés sont construits par liste blanche
 * (`snapshots.ts`) et les clés sensibles sont retirées ici en dernier rempart.
 */

export { HISTORY_ACTIONS, HISTORY_RESOURCES, HISTORY_VIA };
export type { HistoryAction, HistoryResource, HistoryVia };

/** Valeur JSON d'un instantané. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
export type Snapshot = Record<string, JsonValue>;

/** Auteur figé dans l'entrée. `id` null = système (webhook GitHub, script). */
export interface HistoryActor {
  id: string | null;
  name: string;
}

export const SYSTEM_ACTORS = {
  github: { id: null, name: "GitHub (webhook)" },
  script: { id: null, name: "Script serveur" },
} as const satisfies Record<string, HistoryActor>;

export interface ResourceRef {
  type: HistoryResource;
  id: string;
  label: string;
}

export interface ChangeInput {
  actor: HistoryActor;
  /** Par défaut « admin ». « agent » : action préparée par l'agent admin puis validée par l'humain (`actor`). */
  via?: HistoryVia;
  action: HistoryAction;
  resource: ResourceRef;
  before?: Snapshot | null;
  after?: Snapshot | null;
}

/** Clés jamais journalisées, à n'importe quel niveau (dernier rempart : les instantanés sont déjà en liste blanche). */
const FORBIDDEN_KEYS = new Set(
  ["password", "passwordhash", "token", "tokenhash", "secret", "apikey", "ingestkey", "keyhash", "authtoken", "email", "ip"].map((k) =>
    k.toLowerCase(),
  ),
);
/** Au-delà, une valeur texte est tronquée (le corps d'une page ou d'un changelog peut être long). */
export const MAX_TEXT = 20_000;
export const TRUNCATED = "…[tronqué]";
/** Champs ignorés dans le calcul des différences (bruit). */
const DIFF_IGNORED = new Set(["updatedAt"]);

function clean(v: unknown): JsonValue | undefined {
  if (v === undefined || typeof v === "function" || typeof v === "symbol") return undefined;
  if (v === null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "string") return v.length > MAX_TEXT ? v.slice(0, MAX_TEXT) + TRUNCATED : v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v;
  if (typeof v === "bigint") return v.toString();
  if (Array.isArray(v)) return v.map((x) => clean(x) ?? null);
  if (typeof v === "object") return sanitizeSnapshot(v as Record<string, unknown>);
  return undefined;
}

/** Retire les clés sensibles, convertit les dates en ISO, tronque les textes longs. */
export function sanitizeSnapshot(s: Record<string, unknown>): Snapshot {
  const out: Snapshot = {};
  for (const [k, v] of Object.entries(s)) {
    if (FORBIDDEN_KEYS.has(k.toLowerCase())) continue;
    const c = clean(v);
    if (c !== undefined) out[k] = c;
  }
  return out;
}

/** Ne garde que les champs qui changent (comparaison JSON), hors champs de bruit. */
export function diffSnapshots(before: Snapshot, after: Snapshot): { before: Snapshot; after: Snapshot } {
  const b: Snapshot = {};
  const a: Snapshot = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (DIFF_IGNORED.has(k)) continue;
    if (JSON.stringify(before[k] ?? null) === JSON.stringify(after[k] ?? null)) continue;
    b[k] = before[k] ?? null;
    a[k] = after[k] ?? null;
  }
  return { before: b, after: a };
}

const MAX_LABEL = 200;

/**
 * Ajoute une entrée. Création : instantané complet après ; suppression : instantané complet avant ; autre action avec
 * avant et après : seuls les champs modifiés. Une mise à jour sans aucun changement n'écrit rien (retourne null).
 */
export async function recordChange(db: Db, input: ChangeInput, now = new Date()): Promise<string | null> {
  if (!HISTORY_ACTIONS.includes(input.action)) throw new Error(`Action d'historique inconnue : ${input.action}`);
  if (!HISTORY_RESOURCES.includes(input.resource.type)) throw new Error(`Ressource d'historique inconnue : ${input.resource.type}`);
  const via = input.via ?? "admin";
  if (!HISTORY_VIA.includes(via)) throw new Error(`Canal d'historique inconnu : ${via}`);
  const actorName = input.actor.name.trim().slice(0, MAX_LABEL);
  if (!actorName) throw new Error("Auteur d'historique sans nom.");
  if (!input.resource.id) throw new Error("Ressource d'historique sans identifiant.");

  let before = input.before ? sanitizeSnapshot(input.before) : null;
  let after = input.after ? sanitizeSnapshot(input.after) : null;
  if (before && after) {
    const d = diffSnapshots(before, after);
    // Rien n'a changé (enregistrement identique, publication d'un jeu déjà publié…) : aucune entrée.
    if (Object.keys(d.after).length === 0) return null;
    before = d.before;
    after = d.after;
  }
  const id = randomUUID();
  await db.insert(adminHistory).values({
    id,
    actorId: input.actor.id,
    actorName,
    via,
    action: input.action,
    resourceType: input.resource.type,
    resourceId: input.resource.id.slice(0, MAX_LABEL),
    resourceLabel: (input.resource.label || input.resource.id).slice(0, MAX_LABEL),
    before: before ? JSON.stringify(before) : null,
    after: after ? JSON.stringify(after) : null,
    createdAt: now,
  });
  return id;
}

// Lecture ------------------------------------------------------------------------------------------------------------

export const HISTORY_PAGE_SIZE = 50;

export interface HistoryFilters {
  /** Identifiant exact de l'auteur ; la valeur `system` désigne les actions sans auteur humain. */
  actorId?: string;
  /** Nom de l'auteur (insensible à la casse, correspondance partielle) : utile à l'agent (« Akan »). */
  actorName?: string;
  resourceType?: HistoryResource;
  resourceId?: string;
  /** Recherche dans le libellé figé de la ressource (insensible à la casse, partielle). */
  resourceQuery?: string;
  action?: HistoryAction;
  via?: HistoryVia;
  /** Bornes de période : `from` incluse, `to` exclue. */
  from?: Date;
  to?: Date;
}

export interface HistoryItem {
  id: string;
  actorId: string | null;
  actorName: string;
  via: HistoryVia;
  action: HistoryAction;
  resourceType: HistoryResource;
  resourceId: string;
  resourceLabel: string;
  before: Snapshot | null;
  after: Snapshot | null;
  createdAt: Date;
}

/** Échappe %, _ et \ pour un LIKE littéral. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

function whereOf(f: HistoryFilters): SQL | undefined {
  const c: SQL[] = [];
  if (f.actorId === "system") c.push(isNull(adminHistory.actorId));
  else if (f.actorId) c.push(eq(adminHistory.actorId, f.actorId));
  if (f.actorName?.trim()) c.push(sql`lower(${adminHistory.actorName}) like ${"%" + likeEscape(f.actorName.trim().toLowerCase()) + "%"} escape '\\'`);
  if (f.resourceType) c.push(eq(adminHistory.resourceType, f.resourceType));
  if (f.resourceId) c.push(eq(adminHistory.resourceId, f.resourceId));
  if (f.resourceQuery?.trim()) c.push(sql`lower(${adminHistory.resourceLabel}) like ${"%" + likeEscape(f.resourceQuery.trim().toLowerCase()) + "%"} escape '\\'`);
  if (f.action) c.push(eq(adminHistory.action, f.action));
  if (f.via) c.push(eq(adminHistory.via, f.via));
  if (f.from) c.push(gte(adminHistory.createdAt, f.from));
  if (f.to) c.push(lt(adminHistory.createdAt, f.to));
  return c.length ? and(...c) : undefined;
}

function parseJson(s: string | null): Snapshot | null {
  if (!s) return null;
  try {
    const v: unknown = JSON.parse(s);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Snapshot) : null;
  } catch {
    return null;
  }
}

export function toItem(r: typeof adminHistory.$inferSelect): HistoryItem {
  return { ...r, before: parseJson(r.before), after: parseJson(r.after) };
}

/** Entrées les plus récentes d'abord, paginées. */
export async function listHistory(db: Db, f: HistoryFilters = {}, page = 1, pageSize = HISTORY_PAGE_SIZE) {
  const where = whereOf(f);
  const size = Math.min(Math.max(1, Math.trunc(pageSize)), 200);
  const p = Math.max(1, Math.trunc(page));
  const [{ total } = { total: 0 }] = await db.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(adminHistory).where(where);
  const rows = await db
    .select()
    .from(adminHistory)
    .where(where)
    .orderBy(desc(adminHistory.createdAt), desc(adminHistory.id))
    .limit(size)
    .offset((p - 1) * size);
  return { items: rows.map(toItem), total, page: p, pages: Math.max(1, Math.ceil(total / size)) };
}

export async function getHistoryEntry(db: Db, id: string): Promise<HistoryItem | null> {
  const [r] = await db.select().from(adminHistory).where(eq(adminHistory.id, id)).limit(1);
  return r ? toItem(r) : null;
}

/** Auteurs présents dans l'historique (pour le filtre) : id (null = système) et dernier nom connu. */
export async function listHistoryActors(db: Db): Promise<{ id: string | null; name: string }[]> {
  const rows = await db
    .select({ id: adminHistory.actorId, name: sql<string>`max(${adminHistory.actorName})` })
    .from(adminHistory)
    .groupBy(adminHistory.actorId)
    .orderBy(sql`max(${adminHistory.actorName})`);
  return rows;
}

/** Ressources dont le libellé correspond (pour l'agent : « la bannière d'Ascendrya »). */
export async function findHistoryResources(db: Db, query: string, type?: HistoryResource, limit = 20) {
  const q = "%" + likeEscape(query.trim().toLowerCase()) + "%";
  const conds: SQL[] = [sql`lower(${adminHistory.resourceLabel}) like ${q} escape '\\'`];
  if (type) conds.push(eq(adminHistory.resourceType, type));
  return db
    .select({ type: adminHistory.resourceType, id: adminHistory.resourceId, label: sql<string>`max(${adminHistory.resourceLabel})` })
    .from(adminHistory)
    .where(and(...conds))
    .groupBy(adminHistory.resourceType, adminHistory.resourceId)
    .limit(limit);
}
