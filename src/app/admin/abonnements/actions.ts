"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { deleteSubscription } from "@/lib/subscriptions/queries";
import { actorOf, historized } from "@/lib/history/track";

/** Suppression d'une inscription : propriétaire uniquement (contrôle serveur). */
export async function deleteSubscriptionAction(formData: FormData) {
  const user = await requireRole("owner");
  const id = formData.get("id");
  if (typeof id !== "string" || !id) return;
  // L'historique ne garde que le jeu, l'état et la source de l'inscription : jamais l'adresse (voir lib/history/snapshots).
  await historized(getDb(), { actor: actorOf(user), type: "subscription", id }, (tx) => deleteSubscription(tx, id));
  revalidatePath("/admin/abonnements");
}
