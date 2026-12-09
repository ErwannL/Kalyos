"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { localizePath } from "@/i18n/config";
import { localizeMessage } from "@/i18n";
import { getT } from "@/i18n/server";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/validation";
import { clientIp } from "@/lib/auth/origin";
import { resolveMailer } from "@/lib/subscriptions/mailer";
import { confirmSubscription, subscribe, unsubscribe } from "@/lib/subscriptions/service";
import { isTokenShaped } from "@/lib/subscriptions/tokens";

export type SubscribeState = { status: "idle" } | { status: "done" } | { status: "error"; message: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : undefined);

export async function subscribeAction(_prev: SubscribeState, formData: FormData): Promise<SubscribeState> {
  const h = await headers();
  const { lang, t } = await getT();
  const result = await subscribe(
    getDb(),
    { email: str(formData.get("email")), consent: str(formData.get("consent")), game: str(formData.get("game")), website: str(formData.get("website")) },
    { ip: clientIp((n) => h.get(n)), mailer: resolveMailer(), lang },
  );
  if (result.status === "rate_limited") return { status: "error", message: t.errors.tooManyRequests };
  if (result.status === "invalid") return { status: "error", message: localizeMessage(lang, result.message, MIN_PASSWORD_LENGTH) };
  return { status: "done" };
}

// Confirmation et désinscription : déclenchées par un POST (bouton), jamais par le simple affichage d'un lien (préchargement).
export async function confirmAction(formData: FormData) {
  const token = formData.get("token");
  const result = isTokenShaped(token) ? await confirmSubscription(getDb(), token) : "invalid";
  redirect(localizePath((await getT()).lang, `/abonnement/confirmer?fait=${result}`));
}

export async function unsubscribeAction(formData: FormData) {
  const token = formData.get("token");
  if (isTokenShaped(token)) await unsubscribe(getDb(), token);
  redirect(localizePath((await getT()).lang, `/abonnement/desinscrire?fait=${isTokenShaped(token) ? "ok" : "invalid"}`));
}
