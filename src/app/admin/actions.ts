"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { LOGIN_PATH, requireRole } from "@/lib/auth/guards";
import { SESSION_COOKIE, revokeSession } from "@/lib/auth/session";
import { EmailTakenError, createUser } from "@/lib/auth/users";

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
  await requireRole("owner");
  try {
    await createUser(getDb(), {
      email: formData.get("email"),
      name: formData.get("name"),
      role: formData.get("role"),
      password: formData.get("password"),
    });
  } catch (e) {
    if (e instanceof ZodError) return { error: e.issues[0]?.message ?? "Données invalides." };
    if (e instanceof EmailTakenError) return { error: e.message };
    throw e;
  }
  revalidatePath("/admin/utilisateurs");
  return { ok: true };
}
