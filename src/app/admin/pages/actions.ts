"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { localizeAdminMessage } from "@/i18n/admin";
import { getDb } from "@/db/client";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { NotFoundError, SlugTakenError } from "@/lib/content/errors";
import { deletePage, savePage } from "@/lib/content/pages";
import { actorOf, historized } from "@/lib/history/track";
import { revalidatePages } from "@/lib/content/revalidate";
import { idSchema, pageSchema } from "@/lib/content/validation";

export type SavePageState = { error?: string; values?: Record<string, string> };

export async function savePageAction(_prev: SavePageState, formData: FormData): Promise<SavePageState> {
  const user = await requireUser();
  const values = Object.fromEntries([...formData.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  const parsed = pageSchema.safeParse({
    id: values.id ?? "",
    slug: values.slug ?? "",
    title: values.title ?? "",
    body: values.body ?? "",
    published: values.published ?? null,
  });
  if (!parsed.success) return { error: localizeAdminMessage(user.locale, parsed.error.issues[0]?.message ?? ""), values };
  try {
    const input = parsed.data;
    const { page, previousSlug } = await historized(
      getDb(),
      { actor: actorOf(user), type: "page", id: input.id ?? ((r: Awaited<ReturnType<typeof savePage>>) => r.page.id) },
      (tx) => savePage(tx, input),
    );
    revalidatePages(page.slug, previousSlug);
  } catch (e) {
    if (e instanceof SlugTakenError || e instanceof NotFoundError) return { error: localizeAdminMessage(user.locale, e.message), values };
    throw e;
  }
  redirect("/admin/pages");
}

// Suppression : réservée au rôle owner, vérifiée côté serveur avant toute écriture.
export async function deletePageAction(formData: FormData): Promise<void> {
  const user = await requireRole("owner");
  const id = idSchema.parse(formData.get("id"));
  const page = await historized(getDb(), { actor: actorOf(user), type: "page", id }, (tx) => deletePage(tx, id));
  revalidatePages(page.slug);
  revalidatePath("/admin/pages");
}
