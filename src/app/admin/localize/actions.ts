"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminT, localizeAdminMessage } from "@/i18n/admin";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/content/errors";
import { idSchema } from "@/lib/content/validation";
import { DrizzleSeriesMemoryStore } from "@/lib/localize/db-store";
import { MAX_LOCALIZE_FILE_BYTES } from "@/lib/localize/formats";
import { getTranslator } from "@/lib/localize/get-translator";
import { characterFromForm, expressionFromForm, glossaryFromForm } from "@/lib/localize/memory-forms";
import {
  ImportError,
  QuotaExceededError,
  createProject,
  deleteFile,
  deleteProject,
  entryUpdateSchema,
  estimateTranslation,
  getFile,
  getProject,
  importFile,
  projectSchema,
  translateEntries,
  updateEntry,
  type TranslationEstimate,
  type TranslationResult,
} from "@/lib/localize/service";
import { TranslationError } from "@/lib/localize/translator";

export type FormState = { ok?: boolean; error?: string };

const text = (fd: FormData, k: string): string => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const nullable = (s: string): string | null => (s.trim() === "" ? null : s.trim());

// Projets --------------------------------------------------------------------------------------------------------

export async function createProjectAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = projectSchema.safeParse({
    name: text(fd, "name"),
    sourceLang: nullable(text(fd, "sourceLang")),
    targetLang: text(fd, "targetLang"),
    gameId: nullable(text(fd, "gameId")),
    description: nullable(text(fd, "description")),
  });
  if (!parsed.success) return { error: localizeAdminMessage(user.locale, parsed.error.issues[0]?.message ?? "") };
  const id = await createProject(getDb(), parsed.data);
  revalidatePath("/admin/localize");
  redirect(`/admin/localize/${id}`);
}

// Suppression : propriétaire uniquement, vérifié côté serveur avant toute écriture.
export async function deleteProjectAction(fd: FormData): Promise<void> {
  await requireRole("owner");
  await deleteProject(getDb(), idSchema.parse(fd.get("id")));
  revalidatePath("/admin/localize");
  redirect("/admin/localize");
}

// Fichiers -------------------------------------------------------------------------------------------------------

export async function uploadFileAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const t = adminT(user.locale).errors;
  const projectId = idSchema.safeParse(fd.get("projectId"));
  const file = fd.get("file");
  if (!projectId.success) return { error: t.invalidProject };
  if (!(file instanceof File) || file.size === 0) return { error: t.chooseFile };
  // Contrôle de taille avant de lire le contenu en mémoire.
  if (file.size > MAX_LOCALIZE_FILE_BYTES) return { error: t.fileTooLarge };
  try {
    await importFile(getDb(), { projectId: projectId.data, filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()), userId: user.id });
  } catch (e) {
    if (e instanceof ImportError || e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
  revalidatePath(`/admin/localize/${projectId.data}`);
  return { ok: true };
}

export async function deleteFileAction(fd: FormData): Promise<void> {
  await requireRole("owner");
  const file = await getFile(getDb(), idSchema.parse(fd.get("id")));
  if (!file) return;
  await deleteFile(getDb(), file.id);
  revalidatePath(`/admin/localize/${file.projectId}`);
  redirect(`/admin/localize/${file.projectId}`);
}

// Entrées --------------------------------------------------------------------------------------------------------

export async function updateEntryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = idSchema.safeParse(fd.get("id"));
  const parsed = entryUpdateSchema.safeParse({
    // Un textarea soumet des fins de ligne CRLF : on revient à LF.
    target: text(fd, "target").replace(/\r\n/g, "\n"),
    state: text(fd, "state"),
    notes: text(fd, "notes"),
  });
  if (!id.success || !parsed.success) return { error: parsed.success ? adminT(user.locale).errors.invalidEntry : localizeAdminMessage(user.locale, parsed.error.issues[0]?.message ?? "") };
  try {
    const fileId = await updateEntry(getDb(), id.data, parsed.data);
    revalidatePath(`/admin/localize/fichiers/${fileId}`);
  } catch (e) {
    if (e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
  return { ok: true };
}

// Traduction IA (uniquement sur clic ; jamais automatique) --------------------------------------------------------

const idsSchema = z.array(idSchema).max(1000).optional();

export async function estimateAction(fileId: string, entryIds?: string[]): Promise<{ estimate?: TranslationEstimate; error?: string }> {
  const user = await requireUser();
  const ids = idsSchema.safeParse(entryIds);
  if (!ids.success) return { error: adminT(user.locale).errors.invalidSelection };
  try {
    return { estimate: await estimateTranslation(getDb(), { userId: user.id, fileId: idSchema.parse(fileId), entryIds: ids.data?.length ? ids.data : undefined }) };
  } catch (e) {
    if (e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
}

export async function translateAction(fileId: string, entryIds?: string[]): Promise<{ result?: TranslationResult; error?: string }> {
  const user = await requireUser();
  const ids = idsSchema.safeParse(entryIds);
  if (!ids.success) return { error: adminT(user.locale).errors.invalidSelection };
  try {
    const result = await translateEntries(getDb(), {
      userId: user.id,
      fileId: idSchema.parse(fileId),
      entryIds: ids.data?.length ? ids.data : undefined,
      translator: getTranslator(),
    });
    revalidatePath(`/admin/localize/fichiers/${fileId}`);
    return { result };
  } catch (e) {
    if (e instanceof QuotaExceededError || e instanceof TranslationError || e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    // Erreur du fournisseur (réseau, clé refusée…) : message générique, détail uniquement dans les journaux serveur.
    console.error("[localize] échec de la traduction IA", e instanceof Error ? e.name : "inconnue");
    return { error: adminT(user.locale).errors.translateFailed };
  }
}

// Mémoire de la série ---------------------------------------------------------------------------------------------

async function memoryContext(fd: FormData) {
  const project = await getProject(getDb(), idSchema.parse(fd.get("projectId")));
  if (!project) throw new NotFoundError("Projet");
  return { project, store: new DrizzleSeriesMemoryStore(getDb()) };
}

async function guarded(fd: FormData, fn: (ctx: Awaited<ReturnType<typeof memoryContext>>) => Promise<void>): Promise<FormState> {
  const user = await requireUser();
  try {
    const ctx = await memoryContext(fd);
    await fn(ctx);
    revalidatePath(`/admin/localize/${ctx.project.id}/memoire`);
    return { ok: true };
  } catch (e) {
    if (e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    if (e instanceof z.ZodError) return { error: localizeAdminMessage(user.locale, e.issues[0]?.message ?? "") };
    if (e instanceof Error && !/^SQLITE|libsql|Failed query/i.test(e.message)) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
}

export async function saveGlossaryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  return guarded(fd, async ({ project, store }) => {
    await store.upsertGlossaryEntry(glossaryFromForm(fd, project.targetLang, project.id, await store.listGlossary(project.id)));
  });
}
export async function saveCharacterAction(_prev: FormState, fd: FormData): Promise<FormState> {
  return guarded(fd, async ({ project, store }) => {
    await store.upsertCharacter(characterFromForm(fd, project.targetLang, project.id, await store.listCharacters(project.id)));
  });
}
export async function saveExpressionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  return guarded(fd, async ({ project, store }) => {
    await store.upsertExpression(expressionFromForm(fd, project.targetLang, project.id, await store.listExpressions(project.id)));
  });
}

async function deleteMemory(fd: FormData, kind: "glossary" | "character" | "expression"): Promise<void> {
  await requireRole("owner");
  const { project, store } = await memoryContext(fd);
  const id = idSchema.parse(fd.get("id"));
  if (kind === "glossary") await store.deleteGlossaryEntry(project.id, id);
  else if (kind === "character") await store.deleteCharacter(project.id, id);
  else await store.deleteExpression(project.id, id);
  revalidatePath(`/admin/localize/${project.id}/memoire`);
}
export async function deleteGlossaryAction(fd: FormData): Promise<void> {
  await deleteMemory(fd, "glossary");
}
export async function deleteCharacterAction(fd: FormData): Promise<void> {
  await deleteMemory(fd, "character");
}
export async function deleteExpressionAction(fd: FormData): Promise<void> {
  await deleteMemory(fd, "expression");
}
