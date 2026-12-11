"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { GithubProfileError, githubUsernameSchema, verifyGithubProfile } from "@/lib/github-members";
import { actorOf } from "@/lib/history/track";
import { setMemberGithubWithHistory } from "@/lib/history/github";
import { adminT } from "@/i18n/admin";

export type MemberGithubState = { ok?: boolean; error?: string; message?: string };

const inputSchema = z.object({ userId: z.string().min(1).max(100), github: githubUsernameSchema });

/** Renseigne ou efface le profil GitHub d'un membre (owner seulement). Le profil est vérifié auprès de GitHub avant l'enregistrement. */
export async function saveMemberGithubAction(_prev: MemberGithubState, formData: FormData): Promise<MemberGithubState> {
  const owner = await requireRole("owner");
  const t = adminT(owner.locale).githubMembers;
  const parsed = inputSchema.safeParse({ userId: formData.get("userId"), github: formData.get("github") ?? "" });
  if (!parsed.success) return { error: t.invalid };
  const { userId, github } = parsed.data;
  const db = getDb();
  if (github === null) {
    await setMemberGithubWithHistory(db, { actor: actorOf(owner) }, userId, null);
    revalidatePath("/admin/utilisateurs");
    revalidatePath("/studio");
    return { ok: true, message: t.cleared };
  }
  try {
    const profile = await verifyGithubProfile(github);
    await setMemberGithubWithHistory(db, { actor: actorOf(owner) }, userId, { login: profile.login, verifiedAt: new Date() });
  } catch (e) {
    if (e instanceof GithubProfileError) {
      const map = {
        not_found: t.notFound,
        not_a_user: t.notAUser,
        rate_limited: t.rateLimited,
        unavailable: t.unavailable,
        invalid_response: t.invalidResponse,
      } as const;
      return { error: map[e.code] };
    }
    throw e;
  }
  revalidatePath("/admin/utilisateurs");
  revalidatePath("/studio");
  return { ok: true, message: t.saved };
}
