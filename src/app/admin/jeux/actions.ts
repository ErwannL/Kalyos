"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { NotFoundError, SlugTakenError } from "@/lib/content/errors";
import { deleteGame, getGameById, moveGame, saveGame, setGamePublished } from "@/lib/content/games";
import { revalidateGames } from "@/lib/content/revalidate";
import { fetchPublishedReleases, GithubImportError } from "@/lib/github/client";
import { upsertRelease } from "@/lib/github/store";
import { gameSchema, idSchema } from "@/lib/content/validation";

export type SaveGameState = { error?: string; values?: Record<string, string> };

const text = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

export async function saveGameAction(_prev: SaveGameState, formData: FormData): Promise<SaveGameState> {
  await requireUser();
  const values = text(formData);
  const parsed = gameSchema.safeParse({
    id: values.id ?? "",
    slug: values.slug ?? "",
    name: values.name ?? "",
    pitch: values.pitch ?? "",
    description: values.description ?? "",
    status: values.status ?? "",
    genre: values.genre ?? "",
    accentColor: values.accentColor ?? "",
    externalUrl: values.externalUrl ?? "",
    githubRepo: values.githubRepo ?? "",
    coverMediaId: values.coverMediaId ?? "",
    placeholder: values.placeholder ?? null,
    published: values.published ?? null,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Données invalides.", values };
  try {
    const { game, previousSlug } = await saveGame(getDb(), parsed.data);
    revalidateGames(game.slug, previousSlug);
  } catch (e) {
    if (e instanceof SlugTakenError || e instanceof NotFoundError) return { error: e.message, values };
    throw e;
  }
  redirect("/admin/jeux");
}

export async function togglePublishedAction(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.parse(formData.get("id"));
  const game = await setGamePublished(getDb(), id, formData.get("published") === "true");
  revalidateGames(game.slug);
  revalidatePathAdmin();
}

export async function moveGameAction(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.parse(formData.get("id"));
  const direction = formData.get("direction") === "up" ? "up" : "down";
  await moveGame(getDb(), id, direction);
  revalidateGames();
  revalidatePathAdmin();
}

// Suppression : réservée au rôle owner, vérifiée côté serveur avant toute écriture.
export async function deleteGameAction(formData: FormData): Promise<void> {
  await requireRole("owner");
  const id = idSchema.parse(formData.get("id"));
  const game = await deleteGame(getDb(), id);
  revalidateGames(game.slug);
  revalidatePathAdmin();
}

function revalidatePathAdmin() {
  revalidatePath("/admin/jeux");
}

export type ImportReleasesState = { error?: string; message?: string };

export async function importReleasesAction(_prev: ImportReleasesState, formData: FormData): Promise<ImportReleasesState> {
  await requireUser();
  const id = idSchema.parse(formData.get("id"));
  const db = getDb();
  const game = await getGameById(db, id);
  if (!game) return { error: "Jeu introuvable." };
  if (!game.githubRepo) return { error: "Aucun repo GitHub lié : enregistrez-le d'abord." };
  try {
    const list = await fetchPublishedReleases(game.githubRepo, { token: process.env.GITHUB_TOKEN });
    for (const r of list) await upsertRelease(db, game.id, r);
    revalidateGames(game.slug);
    return { message: `${list.length} release(s) importée(s) depuis ${game.githubRepo}.` };
  } catch (e) {
    if (e instanceof GithubImportError) return { error: e.message };
    throw e;
  }
}
