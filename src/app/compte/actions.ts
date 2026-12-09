"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { clientIp } from "@/lib/auth/origin";
import { authenticatePlayer, deletePlayerAccount, registerPlayer } from "@/lib/players/accounts";
import { PLAYER_LOGIN_PATH, requirePlayer } from "@/lib/players/guards";
import { resolveMailer } from "@/lib/subscriptions/mailer";
import { subscribeFromAccount, unsubscribeFromAccount } from "@/lib/subscriptions/account";
import {
  PLAYER_COOKIE,
  createPlayerSession,
  playerCookieOptions,
  revokePlayerSession,
} from "@/lib/players/sessions";

export type FormState = { error?: string };

const TOO_MANY = "Trop de tentatives. Réessayez plus tard.";

async function startSession(playerId: string) {
  const { token, expiresAt } = await createPlayerSession(getDb(), playerId);
  (await cookies()).set(PLAYER_COOKIE, token, playerCookieOptions(expiresAt));
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const h = await headers();
  const result = await registerPlayer(
    getDb(),
    {
      email: formData.get("email"),
      displayName: formData.get("displayName"),
      password: formData.get("password"),
      consent: formData.get("consent"),
    },
    clientIp((n) => h.get(n)),
  );
  if (result.status === 429) return { error: TOO_MANY };
  if (result.status === 400) return { error: result.message };
  if (result.status === 409) return { error: "Un compte existe déjà avec cette adresse e-mail." };
  await startSession(result.player.id);
  redirect("/compte");
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const h = await headers();
  const result = await authenticatePlayer(
    getDb(),
    { email: formData.get("email"), password: formData.get("password") },
    clientIp((n) => h.get(n)),
  );
  if (result.status === 429) return { error: TOO_MANY };
  if (result.status === 400) return { error: "Adresse e-mail ou mot de passe manquant ou invalide." };
  if (result.status !== 200) return { error: "Identifiants incorrects." };
  await startSession(result.player.id);
  redirect("/compte");
}

// Se déconnecter ne demande aucun privilège : idempotent, sans session on supprime un jeton inexistant.
export async function logoutAction() {
  const jar = await cookies();
  await revokePlayerSession(getDb(), jar.get(PLAYER_COOKIE)?.value);
  jar.delete(PLAYER_COOKIE);
  redirect(PLAYER_LOGIN_PATH);
}

export async function deleteAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const player = await requirePlayer();
  const result = await deletePlayerAccount(getDb(), player.id, formData.get("password"));
  if (result.status === 429) return { error: TOO_MANY };
  if (result.status === 400) return { error: "Mot de passe requis pour confirmer." };
  if (result.status === 401) return { error: "Mot de passe incorrect." };
  (await cookies()).delete(PLAYER_COOKIE);
  redirect(`${PLAYER_LOGIN_PATH}?supprime=1`);
}

// Newsletter du compte : l'adresse vient toujours de la session (jamais du formulaire). Les Server Actions
// vérifient l'en-tête Origin (protection CSRF de Next) ; l'identité vient du cookie de session, pas d'un champ.
export type NewsletterState = { status: "idle" } | { status: "done" } | { status: "error"; message: string };

export async function accountSubscribeAction(_prev: NewsletterState, formData: FormData): Promise<NewsletterState> {
  const player = await requirePlayer();
  const h = await headers();
  const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : undefined);
  const result = await subscribeFromAccount(
    getDb(),
    player,
    { game: str(formData.get("game")), consent: str(formData.get("consent")) },
    { ip: clientIp((n) => h.get(n)), mailer: resolveMailer() },
  );
  if (result.status === "rate_limited") return { status: "error", message: TOO_MANY };
  if (result.status === "invalid") return { status: "error", message: result.message };
  revalidatePath("/compte");
  return { status: "done" };
}

export async function accountUnsubscribeAction(formData: FormData) {
  const player = await requirePlayer();
  const id = formData.get("id");
  if (typeof id === "string" && id.length > 0 && id.length <= 100) await unsubscribeFromAccount(getDb(), player, id);
  revalidatePath("/compte");
}
