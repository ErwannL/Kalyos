"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { GithubConsentError } from "@/lib/github-members";
import { actorOf } from "@/lib/history/track";
import { setOwnGithubPublicWithHistory } from "@/lib/history/github";
import { adminT } from "@/i18n/admin";

export type GithubConsentState = { ok?: boolean; error?: string };

/** Accord du membre pour l'affichage de son GitHub. Agit uniquement sur le compte de la session : aucun identifiant n'est lu dans le formulaire. */
export async function setMyGithubPublicAction(_prev: GithubConsentState, formData: FormData): Promise<GithubConsentState> {
  const user = await requireUser();
  const visible = formData.get("githubPublic") === "on";
  try {
    await setOwnGithubPublicWithHistory(getDb(), { actor: actorOf(user) }, user.id, visible);
  } catch (e) {
    if (e instanceof GithubConsentError) return { error: adminT(user.locale).githubMembers.consentFailed };
    throw e;
  }
  revalidatePath("/admin");
  revalidatePath("/admin/utilisateurs");
  revalidatePath("/studio");
  return { ok: true };
}
