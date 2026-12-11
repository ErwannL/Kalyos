"use server";

import { revalidatePath } from "next/cache";
import { adminT, localizeAdminMessage } from "@/i18n/admin";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/content/errors";
import { revalidateGames } from "@/lib/content/revalidate";
import { idSchema, mediaAltSchema } from "@/lib/content/validation";
import { MAX_UPLOAD_BYTES } from "@/lib/media/magic";
import { getStorage } from "@/lib/media/storage";
import { actorOf, historized } from "@/lib/history/track";
import { UploadError, deleteMedia, updateMediaAlt, uploadMedia } from "@/lib/media/upload";

export type MediaState = { ok?: boolean; error?: string };

export async function uploadMediaAction(_prev: MediaState, formData: FormData): Promise<MediaState> {
  const user = await requireUser();
  const file = formData.get("file");
  const t = adminT(user.locale).errors;
  if (!(file instanceof File) || file.size === 0) return { error: t.chooseFile };
  // Contrôle de taille avant de lire le contenu en mémoire.
  if (file.size > MAX_UPLOAD_BYTES) return { error: t.fileTooLarge };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await historized(getDb(), { actor: actorOf(user), type: "media", id: (m: { id: string }) => m.id }, (tx) =>
      uploadMedia(tx, getStorage(), { bytes, filename: file.name, alt: formData.get("alt"), userId: user.id }),
    );
  } catch (e) {
    if (e instanceof UploadError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
  revalidatePath("/admin/medias");
  return { ok: true };
}

export async function updateAltAction(_prev: MediaState, formData: FormData): Promise<MediaState> {
  const user = await requireUser();
  const t = adminT(user.locale).errors;
  const id = idSchema.safeParse(formData.get("id"));
  const alt = mediaAltSchema.safeParse(formData.get("alt"));
  if (!id.success) return { error: t.invalidMedia };
  if (!alt.success) return { error: localizeAdminMessage(user.locale, alt.error.issues[0]?.message ?? "") || t.invalidAlt };
  try {
    const mediaId = id.data;
    const altText = alt.data;
    await historized(getDb(), { actor: actorOf(user), type: "media", id: mediaId }, (tx) => updateMediaAlt(tx, mediaId, altText));
  } catch (e) {
    if (e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
  revalidatePath("/admin/medias");
  revalidateGames();
  return { ok: true };
}

// Suppression : réservée au rôle owner, vérifiée côté serveur avant toute écriture.
export async function deleteMediaAction(formData: FormData): Promise<void> {
  const user = await requireRole("owner");
  const id = idSchema.parse(formData.get("id"));
  await historized(getDb(), { actor: actorOf(user), type: "media", id }, (tx) => deleteMedia(tx, getStorage(), id));
  revalidatePath("/admin/medias");
  revalidateGames();
}
