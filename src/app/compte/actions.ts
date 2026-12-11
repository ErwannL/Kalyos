"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { localizePath } from "@/i18n/config";
import { localizeMessage } from "@/i18n";
import { getT } from "@/i18n/server";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/validation";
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

async function startSession(playerId: string) {
  const { token, expiresAt } = await createPlayerSession(getDb(), playerId);
  (await cookies()).set(PLAYER_COOKIE, token, playerCookieOptions(expiresAt));
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const h = await headers();
  const { lang, t } = await getT();
  const result = await registerPlayer(
    getDb(),
    {
      email: formData.get("email"),
      username: formData.get("username"),
      password: formData.get("password"),
      consent: formData.get("consent"),
    },
    clientIp((n) => h.get(n)),
  );
  if (result.status === 429) return { error: t.errors.tooMany };
  if (result.status === 400) return { error: localizeMessage(lang, result.message, MIN_PASSWORD_LENGTH) };
  if (result.status === 409) return { error: result.field === "username" ? t.errors.usernameTaken : t.errors.accountExists };
  await startSession(result.player.id);
  redirect(localizePath(lang, "/compte"));
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const h = await headers();
  const { lang, t } = await getT();
  const result = await authenticatePlayer(
    getDb(),
    { login: formData.get("login"), password: formData.get("password") },
    clientIp((n) => h.get(n)),
  );
  if (result.status === 429) return { error: t.errors.tooMany };
  if (result.status === 400) return { error: t.errors.loginInvalid };
  if (result.status !== 200) return { error: t.errors.badCredentials };
  await startSession(result.player.id);
  redirect(localizePath(lang, "/compte"));
}

// Se déconnecter ne demande aucun privilège : idempotent, sans session on supprime un jeton inexistant.
export async function logoutAction() {
  const jar = await cookies();
  await revokePlayerSession(getDb(), jar.get(PLAYER_COOKIE)?.value);
  jar.delete(PLAYER_COOKIE);
  redirect(localizePath((await getT()).lang, PLAYER_LOGIN_PATH));
}

export async function deleteAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const player = await requirePlayer();
  const { lang, t } = await getT();
  const result = await deletePlayerAccount(getDb(), player.id, formData.get("password"));
  if (result.status === 429) return { error: t.errors.tooMany };
  if (result.status === 400) return { error: t.errors.passwordRequired };
  if (result.status === 401) return { error: t.errors.wrongPassword };
  if (result.status === 502) return { error: t.errors.gameDeleteFailed };
  (await cookies()).delete(PLAYER_COOKIE);
  redirect(localizePath(lang, `${PLAYER_LOGIN_PATH}?supprime=1`));
}

// Newsletter du compte : l'adresse vient toujours de la session (jamais du formulaire). Les Server Actions
// vérifient l'en-tête Origin (protection CSRF de Next) ; l'identité vient du cookie de session, pas d'un champ.
export type NewsletterState = { status: "idle" } | { status: "done" } | { status: "error"; message: string };

export async function accountSubscribeAction(_prev: NewsletterState, formData: FormData): Promise<NewsletterState> {
  const player = await requirePlayer();
  const h = await headers();
  const { lang, t } = await getT();
  const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : undefined);
  const result = await subscribeFromAccount(
    getDb(),
    player,
    { game: str(formData.get("game")), consent: str(formData.get("consent")) },
    { ip: clientIp((n) => h.get(n)), mailer: resolveMailer(), lang },
  );
  if (result.status === "rate_limited") return { status: "error", message: t.errors.tooMany };
  if (result.status === "invalid") return { status: "error", message: localizeMessage(lang, result.message, MIN_PASSWORD_LENGTH) };
  revalidatePath("/compte");
  return { status: "done" };
}

export async function accountUnsubscribeAction(formData: FormData) {
  const player = await requirePlayer();
  const id = formData.get("id");
  if (typeof id === "string" && id.length > 0 && id.length <= 100) await unsubscribeFromAccount(getDb(), player, id);
  revalidatePath("/compte");
}
