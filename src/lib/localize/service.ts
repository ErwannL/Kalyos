import { and, asc, count, eq, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { LOC_STATES, locEntries, locFiles, locProjects, type LocState } from "@/db/schema";
import { NotFoundError } from "@/lib/content/errors";
import { DrizzleSeriesMemoryStore } from "./db-store";
import { exportFile, inspectUpload } from "./formats";
import { buildSystemPrompt, buildUserPrompt } from "./prompt";
import { SeriesMemoryService } from "@manga/series-memory";
import { QuotaExceededError, assertQuota, dailyTokenLimit, recordUsage, tokensUsedToday } from "./usage";
import {
  estimateOutputTokens,
  estimateTokens,
  planBatches,
  type RejectedItem,
  type TranslateItem,
  type Translator,
} from "./translator";

/** Au plus ce nombre d'entrées par clic (durée de la requête) ; le reste se traduit au clic suivant. */
export const MAX_ENTRIES_PER_RUN = 100;
export const PAGE_SIZE = 50;

export const langSchema = z
  .string()
  .trim()
  .min(2, "Code de langue requis.")
  .max(16, "Code de langue trop long.")
  .regex(/^[A-Za-z][A-Za-z0-9_-]*$/, "Code de langue invalide (ex. fr, en, pt-BR).");

export const projectSchema = z.object({
  name: z.string().trim().min(1, "Nom requis.").max(120),
  sourceLang: langSchema.nullable(),
  targetLang: langSchema,
  gameId: z.string().min(1).nullable(),
  description: z.string().trim().max(1000).nullable(),
});
export type ProjectInput = z.infer<typeof projectSchema>;

export const entryUpdateSchema = z.object({
  target: z.string().max(20_000),
  state: z.enum(LOC_STATES),
  notes: z.string().max(2000),
});

export function memoryFor(db: Db, projectId: string): SeriesMemoryService {
  return new SeriesMemoryService({ store: new DrizzleSeriesMemoryStore(db), seriesId: projectId });
}

// Projets -------------------------------------------------------------------------------------------------------

export async function createProject(db: Db, input: ProjectInput) {
  const id = crypto.randomUUID();
  await db.insert(locProjects).values({ id, ...input, createdAt: new Date() });
  return id;
}

export async function listProjects(db: Db) {
  return db.select().from(locProjects).orderBy(asc(locProjects.name));
}

export async function getProject(db: Db, id: string) {
  const [p] = await db.select().from(locProjects).where(eq(locProjects.id, id));
  return p ?? null;
}

export async function deleteProject(db: Db, id: string): Promise<void> {
  await db.delete(locProjects).where(eq(locProjects.id, id));
}

// Fichiers ------------------------------------------------------------------------------------------------------

export class ImportError extends Error {}

export async function importFile(db: Db, input: { projectId: string; filename: string; bytes: Uint8Array; userId: string }) {
  const project = await getProject(db, input.projectId);
  if (!project) throw new NotFoundError("Projet");
  let inspected;
  try {
    inspected = inspectUpload(input.filename, input.bytes, project.targetLang);
  } catch (e) {
    throw new ImportError(e instanceof Error ? e.message : "Fichier invalide.");
  }
  const name = input.filename.replace(/^.*[\\/]/, "").slice(0, 200) || `fichier.${inspected.format}`;
  const fileId = crypto.randomUUID();
  const now = new Date();
  await db.insert(locFiles).values({
    id: fileId,
    projectId: project.id,
    format: inspected.format,
    name,
    targetLang: project.targetLang,
    content: inspected.text,
    createdAt: now,
    createdBy: input.userId,
  });
  const rows = inspected.entries.map((e) => ({
    id: crypto.randomUUID(),
    fileId,
    position: e.position,
    key: e.key,
    context: e.context,
    source: e.source,
    target: e.target,
    // Une traduction déjà présente dans le fichier est considérée comme relue (jamais écrasée par l'IA).
    state: (e.target !== "" ? "relu" : "à-traduire") as LocState,
    notes: "",
    updatedAt: now,
  }));
  for (let i = 0; i < rows.length; i += 200) await db.insert(locEntries).values(rows.slice(i, i + 200));
  return { fileId, entries: rows.length };
}

export async function listFiles(db: Db, projectId: string) {
  return db
    .select({
      id: locFiles.id,
      name: locFiles.name,
      format: locFiles.format,
      targetLang: locFiles.targetLang,
      createdAt: locFiles.createdAt,
      entries: count(locEntries.id),
      pending: sql<number>`coalesce(sum(case when ${locEntries.state} = 'à-traduire' then 1 else 0 end), 0)`,
    })
    .from(locFiles)
    .leftJoin(locEntries, eq(locEntries.fileId, locFiles.id))
    .where(eq(locFiles.projectId, projectId))
    .groupBy(locFiles.id)
    .orderBy(asc(locFiles.createdAt));
}

export async function getFile(db: Db, id: string) {
  const [f] = await db
    .select({
      id: locFiles.id,
      projectId: locFiles.projectId,
      format: locFiles.format,
      name: locFiles.name,
      targetLang: locFiles.targetLang,
      createdAt: locFiles.createdAt,
    })
    .from(locFiles)
    .where(eq(locFiles.id, id));
  return f ?? null;
}

export async function deleteFile(db: Db, id: string): Promise<void> {
  await db.delete(locFiles).where(eq(locFiles.id, id));
}

// Entrées -------------------------------------------------------------------------------------------------------

const escapeLike = (s: string): string => s.replace(/[\\%_]/g, "\\$&");

export async function listEntries(db: Db, fileId: string, opts: { state?: LocState; q?: string; page?: number } = {}) {
  const conds = [eq(locEntries.fileId, fileId)];
  if (opts.state) conds.push(eq(locEntries.state, opts.state));
  const q = opts.q?.trim();
  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    conds.push(
      or(
        sql`${locEntries.key} like ${pattern} escape '\\'`,
        sql`${locEntries.source} like ${pattern} escape '\\'`,
        sql`${locEntries.target} like ${pattern} escape '\\'`,
      )!,
    );
  }
  const where = and(...conds);
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(locEntries).where(where);
  const page = Math.max(1, opts.page ?? 1);
  const rows = await db
    .select()
    .from(locEntries)
    .where(where)
    .orderBy(asc(locEntries.position))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function stateCounts(db: Db, fileId: string): Promise<Record<LocState, number>> {
  const rows = await db
    .select({ state: locEntries.state, n: count() })
    .from(locEntries)
    .where(eq(locEntries.fileId, fileId))
    .groupBy(locEntries.state);
  const out: Record<LocState, number> = { "à-traduire": 0, "traduit-ia": 0, relu: 0 };
  for (const r of rows) out[r.state] = r.n;
  return out;
}

export async function updateEntry(db: Db, id: string, input: z.infer<typeof entryUpdateSchema>) {
  const rows = await db
    .update(locEntries)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(locEntries.id, id))
    .returning({ fileId: locEntries.fileId });
  if (!rows[0]) throw new NotFoundError("Entrée");
  return rows[0].fileId;
}

/** Contenu exporté : l'original, avec seulement les cibles modifiées remplacées. */
export async function exportFileContent(db: Db, fileId: string) {
  const [file] = await db.select().from(locFiles).where(eq(locFiles.id, fileId));
  if (!file) throw new NotFoundError("Fichier");
  const entries = await db
    .select({ position: locEntries.position, key: locEntries.key, target: locEntries.target })
    .from(locEntries)
    .where(eq(locEntries.fileId, fileId));
  return { name: file.name, format: file.format, content: exportFile(file.format, file.content, file.targetLang, entries) };
}

// Traduction IA -------------------------------------------------------------------------------------------------

async function eligible(db: Db, fileId: string, entryIds?: string[]) {
  const rows = await db
    .select({ id: locEntries.id, source: locEntries.source, state: locEntries.state, target: locEntries.target, updatedAt: locEntries.updatedAt })
    .from(locEntries)
    .where(
      entryIds
        ? and(eq(locEntries.fileId, fileId), inArray(locEntries.id, entryIds.slice(0, 1000)))
        : and(eq(locEntries.fileId, fileId), eq(locEntries.state, "à-traduire")),
    )
    .orderBy(asc(locEntries.position));
  // Une entrée relue n'est jamais écrasée ; une source vide n'a rien à traduire.
  const todo = rows.filter((r) => r.state !== "relu" && r.source.trim() !== "");
  const picked = todo.slice(0, MAX_ENTRIES_PER_RUN);
  // `seen` : état lu avant l'appel au modèle, base du verrou optimiste à l'écriture.
  const seen = new Map(picked.map((r) => [r.id, { state: r.state, target: r.target, updatedAt: r.updatedAt }]));
  return { items: picked.map((r): TranslateItem => ({ id: r.id, source: r.source })), seen, skipped: rows.length - todo.length, truncated: todo.length > MAX_ENTRIES_PER_RUN };
}

export interface TranslationEstimate {
  entries: number;
  skipped: number;
  truncated: boolean;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  usedToday: number;
  dailyLimit: number;
}

/** Estimation affichée avant confirmation (aucun appel au modèle). */
export async function estimateTranslation(db: Db, input: { userId: string; fileId: string; entryIds?: string[]; now?: Date }): Promise<TranslationEstimate> {
  const file = await getFile(db, input.fileId);
  if (!file) throw new NotFoundError("Fichier");
  const project = (await getProject(db, file.projectId))!;
  const { items, skipped, truncated } = await eligible(db, file.id, input.entryIds);
  const memory = memoryFor(db, project.id);
  let inputTokens = 0;
  let outputTokens = 0;
  for (const batch of planBatches(items)) {
    const recall = await memory.recall({ sourceLang: project.sourceLang ?? undefined, targetLang: file.targetLang, texts: batch.map((i) => i.source) });
    inputTokens += estimateTokens(buildSystemPrompt({ sourceLang: project.sourceLang ?? undefined, targetLang: file.targetLang, memory: recall }) + buildUserPrompt(batch));
    outputTokens += estimateOutputTokens(batch);
  }
  return {
    entries: items.length,
    skipped,
    truncated,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    usedToday: await tokensUsedToday(db, input.userId, input.now),
    dailyLimit: dailyTokenLimit(),
  };
}

export interface TranslationResult {
  translated: number;
  rejected: Array<RejectedItem & { key: string }>;
  /** Entrées ignorées car modifiées ou relues pendant l'appel au modèle (la traduction IA ne les écrase pas). */
  conflicts: Array<{ id: string; key: string }>;
  warnings: number;
  truncated: boolean;
}

/**
 * Traduit une sélection (ou les entrées « à traduire » du fichier). Le quota du jour est vérifié AVANT tout appel au
 * traducteur ; la consommation réelle est décomptée après chaque appel.
 */
export async function translateEntries(
  db: Db,
  input: { userId: string; fileId: string; entryIds?: string[]; translator: Translator; now?: Date },
): Promise<TranslationResult> {
  const now = input.now ?? new Date();
  const estimate = await estimateTranslation(db, { ...input, now });
  if (estimate.entries === 0) return { translated: 0, rejected: [], conflicts: [], warnings: 0, truncated: false };
  await assertQuota(db, input.userId, estimate.totalTokens, now);

  const file = (await getFile(db, input.fileId))!;
  const project = (await getProject(db, file.projectId))!;
  const { items, seen, truncated } = await eligible(db, file.id, input.entryIds);
  const out = await input.translator.translate({
    sourceLang: project.sourceLang ?? undefined,
    targetLang: file.targetLang,
    items,
    memory: memoryFor(db, project.id),
    onUsage: (u) => recordUsage(db, input.userId, u, now),
  });
  const at = new Date();
  // Verrou optimiste : l'UPDATE n'a lieu que si l'entrée est encore dans l'état lu avant l'appel (updatedAt, état, cible ;
  // l'état et la cible couvrent deux éditions dans la même milliseconde) et jamais sur une entrée « relu ».
  let translated = 0;
  const conflictIds: string[] = [];
  for (const t of out.items) {
    const before = seen.get(t.id);
    if (!before) continue; // Id inconnu de cette exécution : jamais écrit.
    const rows = await db
      .update(locEntries)
      .set({ target: t.text, state: "traduit-ia", updatedAt: at })
      .where(
        and(
          eq(locEntries.id, t.id),
          eq(locEntries.fileId, file.id),
          eq(locEntries.updatedAt, before.updatedAt),
          eq(locEntries.state, before.state),
          eq(locEntries.target, before.target),
          ne(locEntries.state, "relu"),
        ),
      )
      .returning({ id: locEntries.id });
    if (rows.length === 1) translated++;
    else conflictIds.push(t.id);
  }
  const keyIds = [...out.rejected.map((r) => r.id), ...conflictIds];
  const keys = keyIds.length
    ? new Map((await db.select({ id: locEntries.id, key: locEntries.key }).from(locEntries).where(inArray(locEntries.id, keyIds))).map((r) => [r.id, r.key]))
    : new Map<string, string>();
  return {
    translated,
    conflicts: conflictIds.map((id) => ({ id, key: keys.get(id) ?? id })),
    rejected: out.rejected.map((r) => ({ ...r, key: keys.get(r.id) ?? r.id })),
    warnings: out.warnings.length,
    truncated,
  };
}

export { QuotaExceededError };
