"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/content/errors";
import { getGameById } from "@/lib/content/games";
import { idSchema } from "@/lib/content/validation";
import { rotateIngestKey } from "@/lib/crash/keys";
import { crashStatusSchema, setCrashGroupStatus } from "@/lib/crash/queries";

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
