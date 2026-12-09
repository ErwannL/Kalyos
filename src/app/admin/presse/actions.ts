"use server";

import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/content/errors";
import { savePress } from "@/lib/content/press";
import { revalidatePress } from "@/lib/content/revalidate";
import { pressSchema } from "@/lib/content/validation";

export type SavePressState = { error?: string; ok?: boolean };

// Éditeurs et propriétaires peuvent modifier l'espace presse (pas de suppression d'objet : la garde est requireUser).
export async function savePressAction(_prev: SavePressState, formData: FormData): Promise<SavePressState> {
  await requireUser();
  const str = (k: string) => (typeof formData.get(k) === "string" ? (formData.get(k) as string) : "");
  const list = (k: string) => formData.getAll(k).filter((v): v is string => typeof v === "string");
  const parsed = pressSchema.safeParse({
    studioText: str("studioText"),
    contact: str("contact"),
    mediaIds: list("mediaIds"),
    gameIds: list("gameIds"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Données invalides." };
  try {
    await savePress(getDb(), parsed.data);
  } catch (e) {
    if (e instanceof NotFoundError) return { error: e.message };
    throw e;
  }
  revalidatePress();
  return { ok: true };
}
