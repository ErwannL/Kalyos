"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { deleteSubscription } from "@/lib/subscriptions/queries";

/** Suppression d'une inscription : propriétaire uniquement (contrôle serveur). */
export async function deleteSubscriptionAction(formData: FormData) {
  await requireRole("owner");
  const id = formData.get("id");
  if (typeof id !== "string" || !id) return;
  await deleteSubscription(getDb(), id);
  revalidatePath("/admin/abonnements");
}
