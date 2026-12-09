"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { localizeAdminMessage } from "@/i18n/admin";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/content/errors";
import { getGameById } from "@/lib/content/games";
import { revalidateGames } from "@/lib/content/revalidate";
import { KeyTakenError, deleteAchievement, deleteLeaderboard, saveAchievement, saveLeaderboard } from "@/lib/platform/admin";
import { achievementSchema, leaderboardSchema } from "@/lib/platform/validation";
import { idSchema } from "@/lib/content/validation";

export type DataFormState = { error?: string; message?: string };

const text = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

async function loadGame(formData: FormData) {
  const gameId = idSchema.parse(formData.get("gameId"));
  const game = await getGameById(getDb(), gameId);
  if (!game) throw new NotFoundError("Jeu");
  return game;
}

export async function saveAchievementAction(_prev: DataFormState, formData: FormData): Promise<DataFormState> {
  const user = await requireUser();
  const game = await loadGame(formData);
  const parsed = achievementSchema.safeParse(text(formData));
  if (!parsed.success) return { error: localizeAdminMessage(user.locale, parsed.error.issues[0]?.message ?? "") };
  try {
    await saveAchievement(getDb(), game.id, parsed.data);
  } catch (e) {
    if (e instanceof KeyTakenError || e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
  revalidatePath(`/admin/jeux/${game.id}/succes`);
  redirect(`/admin/jeux/${game.id}/succes?enregistre=1`);
}

export async function saveLeaderboardAction(_prev: DataFormState, formData: FormData): Promise<DataFormState> {
  const user = await requireUser();
  const game = await loadGame(formData);
  const parsed = leaderboardSchema.safeParse(text(formData));
  if (!parsed.success) return { error: localizeAdminMessage(user.locale, parsed.error.issues[0]?.message ?? "") };
  try {
    await saveLeaderboard(getDb(), game.id, parsed.data);
  } catch (e) {
    if (e instanceof KeyTakenError || e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
  revalidateGames(game.slug);
  revalidatePath(`/admin/jeux/${game.id}/classements`);
  redirect(`/admin/jeux/${game.id}/classements?enregistre=1`);
}

// Suppressions : réservées au rôle owner, vérifiées côté serveur avant toute écriture.
export async function deleteAchievementAction(formData: FormData): Promise<void> {
  await requireRole("owner");
  const game = await loadGame(formData);
  await deleteAchievement(getDb(), game.id, idSchema.parse(formData.get("id")));
  revalidatePath(`/admin/jeux/${game.id}/succes`);
}

export async function deleteLeaderboardAction(formData: FormData): Promise<void> {
  await requireRole("owner");
  const game = await loadGame(formData);
  await deleteLeaderboard(getDb(), game.id, idSchema.parse(formData.get("id")));
  revalidateGames(game.slug);
  revalidatePath(`/admin/jeux/${game.id}/classements`);
}
