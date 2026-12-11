"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminT, localizeAdminMessage } from "@/i18n/admin";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { GithubLinkRefusedError, NotFoundError, SlugTakenError } from "@/lib/content/errors";
import { deleteGame, getGameById, moveGame, saveGame, setGamePublished } from "@/lib/content/games";
import { revalidateGames } from "@/lib/content/revalidate";
import { fetchPublishedReleases, GithubImportError } from "@/lib/github/client";
import { upsertRelease } from "@/lib/github/store";
import { gameSchema, idSchema } from "@/lib/content/validation";

export type SaveGameState = { error?: string; values?: Record<string, string> };

const text = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

export async function saveGameAction(_prev: SaveGameState, formData: FormData): Promise<SaveGameState> {
  const user = await requireUser();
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
    githubLinkPublic: values.githubLinkPublic ?? null,
    coverMediaId: values.coverMediaId ?? "",
    placeholder: values.placeholder ?? null,
    published: values.published ?? null,
  });
  if (!parsed.success) return { error: localizeAdminMessage(user.locale, parsed.error.issues[0]?.message ?? ""), values };
  try {
    await saveGame(getDb(), parsed.data);
    revalidateGames();
  } catch (e) {
    if (e instanceof GithubLinkRefusedError) {
      const g = adminT(user.locale).githubLinks;
      const labels = e.reasons.map((r) => g.reasonLabels[r.code as keyof typeof g.reasonLabels] ?? r.code);
      return { error: labels.length ? g.form.refusedReasons(labels.join(", ")) : g.form.refusedNoAudit, values };
    }
    if (e instanceof SlugTakenError || e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message), values };
    throw e;
  }
  redirect("/admin/jeux");
}

export async function togglePublishedAction(formData: FormData): Promise<void> {
  await requireUser();
  const id = idSchema.parse(formData.get("id"));
  await setGamePublished(getDb(), id, formData.get("published") === "true");
  revalidateGames();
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
  await deleteGame(getDb(), id);
  revalidateGames();
  revalidatePathAdmin();
}

function revalidatePathAdmin() {
  revalidatePath("/admin/jeux");
}

export type ImportReleasesState = { error?: string; message?: string };

export async function importReleasesAction(_prev: ImportReleasesState, formData: FormData): Promise<ImportReleasesState> {
  const user = await requireUser();
  const t = adminT(user.locale);
  const id = idSchema.parse(formData.get("id"));
  const db = getDb();
  const game = await getGameById(db, id);
  if (!game) return { error: t.errors.gameNotFound };
  if (!game.githubRepo) return { error: t.errors.noRepo };
  try {
    const list = await fetchPublishedReleases(game.githubRepo, { token: process.env.GITHUB_TOKEN });
    for (const r of list) await upsertRelease(db, game.id, r);
    revalidateGames();
    return { message: t.games.releases.imported(list.length, game.githubRepo) };
  } catch (e) {
    if (e instanceof GithubImportError) return { error: localizeAdminMessage(user.locale, e.message) };
    throw e;
  }
}
