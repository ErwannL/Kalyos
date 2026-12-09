"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/content/errors";
import { getGameById } from "@/lib/content/games";
import { idSchema } from "@/lib/content/validation";
import { rotateIngestKey } from "@/lib/crash/keys";
import { crashStatusSchema, setCrashGroupStatus } from "@/lib/crash/queries";
import { deleteCrashGroup } from "@/lib/crash/retention";
import { getCrashStorage } from "@/lib/crash/storage";
import { redirect } from "next/navigation";

export async function setCrashStatusAction(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.parse(formData.get("id"));
  const status = crashStatusSchema.parse(formData.get("status"));
  await setCrashGroupStatus(getDb(), id, status);
  revalidatePath("/admin/crashs");
  revalidatePath(`/admin/crashs/${id}`);
}

// Génération / rotation de la clé d'ingestion : réservée au rôle owner, vérifiée côté serveur. L'ancienne clé est révoquée.
export async function rotateIngestKeyAction(formData: FormData): Promise<void> {
  await requireRole("owner");
  const gameId = idSchema.parse(formData.get("gameId"));
  const db = getDb();
  if (!(await getGameById(db, gameId))) throw new NotFoundError("Jeu");
  await rotateIngestKey(db, gameId);
  revalidatePath(`/admin/jeux/${gameId}`);
}

// Suppression d'un groupe (rapports et archives compris) : réservée à l'owner, journalisée dans audit_log.
export async function deleteCrashGroupAction(formData: FormData): Promise<void> {
  const user = await requireRole("owner");
  const id = idSchema.parse(formData.get("id"));
  await deleteCrashGroup(getDb(), getCrashStorage(), id, user.id);
  revalidatePath("/admin/crashs");
  revalidatePath("/admin/journal");
  redirect("/admin/crashs");
}
