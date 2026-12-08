"use server";

import { headers } from "next/headers";
import { getDb } from "@/db/client";
import { clientIp } from "@/lib/auth/origin";
import { resolveMailer } from "@/lib/subscriptions/mailer";
import { subscribe } from "@/lib/subscriptions/service";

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
