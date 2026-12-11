"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { LOGIN_PATH, requireRole, requireUser } from "@/lib/auth/guards";
import { SESSION_COOKIE, revokeSession } from "@/lib/auth/session";
import { EmailTakenError, createUser, setUserLocale } from "@/lib/auth/users";
import { adminT, localizeAdminMessage } from "@/i18n/admin";
import { actorOf, historized } from "@/lib/history/track";

// Pas de requireUser() : se déconnecter ne demande aucun privilège. Sans session valide l'action ne
// fait que supprimer un jeton inexistant et renvoyer vers la connexion (idempotent, rien d'exposé).
export async function logoutAction() {
  const jar = await cookies();
  await revokeSession(getDb(), jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  redirect(LOGIN_PATH);
}

export type CreateUserState = { ok?: boolean; error?: string };

export async function createUserAction(_prev: CreateUserState, formData: FormData): Promise<CreateUserState> {
  const owner = await requireRole("owner");
  const lang = owner.locale;
  try {
    const input = {
      email: formData.get("email"),
      name: formData.get("name"),
      role: formData.get("role"),
      password: formData.get("password"),
    };
    // L'historique garde le nom, le rôle et la langue du compte créé : jamais l'e-mail ni le mot de passe.
    await historized(getDb(), { actor: actorOf(owner), type: "account", id: (id: string) => id }, (tx) => createUser(tx, input));
  } catch (e) {
    if (e instanceof ZodError) return { error: localizeAdminMessage(lang, e.issues[0]?.message ?? adminT("fr").errors.generic) };
    if (e instanceof EmailTakenError) return { error: localizeAdminMessage(lang, e.message) };
    throw e;
  }
  revalidatePath("/admin/utilisateurs");
  return { ok: true };
}

export type LocaleState = { ok?: boolean; error?: string };

/** Préférence de langue de l'admin : chaque utilisateur staff ne modifie que la sienne (l'identité vient de la session). */
export async function setLocaleAction(_prev: LocaleState, formData: FormData): Promise<LocaleState> {
  const user = await requireUser();
  try {
    const locale = formData.get("locale");
    await historized(getDb(), { actor: actorOf(user), type: "account", id: user.id }, (tx) => setUserLocale(tx, user.id, locale));
  } catch (e) {
    if (e instanceof ZodError) return { error: adminT(user.locale).locale.invalid };
    throw e;
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
