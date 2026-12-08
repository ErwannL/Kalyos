"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { clientIp } from "@/lib/auth/origin";
import { resolveMailer } from "@/lib/subscriptions/mailer";
import { confirmSubscription, subscribe, unsubscribe } from "@/lib/subscriptions/service";
import { isTokenShaped } from "@/lib/subscriptions/tokens";

export type SubscribeState = { status: "idle" } | { status: "done" } | { status: "error"; message: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : undefined);

export async function subscribeAction(_prev: SubscribeState, formData: FormData): Promise<SubscribeState> {
  const h = await headers();
  const result = await subscribe(
    getDb(),
    { email: str(formData.get("email")), consent: str(formData.get("consent")), game: str(formData.get("game")), website: str(formData.get("website")) },
    { ip: clientIp((n) => h.get(n)), mailer: resolveMailer() },
  );
  if (result.status === "rate_limited") return { status: "error", message: "Trop de demandes. Réessayez plus tard." };
  if (result.status === "invalid") return { status: "error", message: result.message };
  return { status: "done" };
}

// Confirmation et désinscription : déclenchées par un POST (bouton), jamais par le simple affichage d'un lien (préchargement).
export async function confirmAction(formData: FormData) {
  const token = formData.get("token");
  const result = isTokenShaped(token) ? await confirmSubscription(getDb(), token) : "invalid";
  redirect(`/abonnement/confirmer?fait=${result}`);
}

export async function unsubscribeAction(formData: FormData) {
  const token = formData.get("token");
  if (isTokenShaped(token)) await unsubscribe(getDb(), token);
  redirect(`/abonnement/desinscrire?fait=${isTokenShaped(token) ? "ok" : "invalid"}`);
}
