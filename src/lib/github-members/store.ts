import { asc, and, eq, isNotNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { users } from "@/db/schema";

export class GithubConsentError extends Error {
  constructor() {
    super("Aucun profil GitHub vérifié pour ce compte.");
    this.name = "GithubConsentError";
  }
}

/**
 * Enregistre (ou efface, avec null) le profil GitHub d'un membre. Si le login change (comparaison insensible à la casse)
 * ou est effacé, l'accord d'affichage du membre est remis à faux : il doit le redonner pour le nouveau profil.
 */
export async function setMemberGithub(db: Db, userId: string, value: { login: string; verifiedAt: Date } | null): Promise<void> {
  const [row] = await db.select({ login: users.githubUsername }).from(users).where(eq(users.id, userId)).limit(1);
  if (!row) return;
  if (value === null) {
    await db.update(users).set({ githubUsername: null, githubVerifiedAt: null, githubPublic: false }).where(eq(users.id, userId));
    return;
  }
  const same = row.login !== null && row.login.toLowerCase() === value.login.toLowerCase();
  await db
    .update(users)
    .set({ githubUsername: value.login, githubVerifiedAt: value.verifiedAt, ...(same ? {} : { githubPublic: false }) })
    .where(eq(users.id, userId));
}

/** Accord du membre pour l'affichage de son profil ; refusé (true) s'il n'a pas de profil vérifié. */
export async function setOwnGithubPublic(db: Db, userId: string, visible: boolean): Promise<void> {
  if (visible) {
    const [row] = await db
      .select({ login: users.githubUsername, verifiedAt: users.githubVerifiedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!row?.login || !row.verifiedAt) throw new GithubConsentError();
  }
  await db.update(users).set({ githubPublic: visible }).where(eq(users.id, userId));
}

/** Membres à afficher sur la page studio : login vérifié ET accord du membre. Jamais l'e-mail. */
export async function listPublicGithubMembers(db: Db): Promise<{ name: string; githubUsername: string }[]> {
  const rows = await db
    .select({ name: users.name, githubUsername: users.githubUsername })
    .from(users)
    .where(and(isNotNull(users.githubUsername), isNotNull(users.githubVerifiedAt), eq(users.githubPublic, true)))
    .orderBy(asc(users.createdAt));
  return rows.flatMap((r) => (r.githubUsername ? [{ name: r.name, githubUsername: r.githubUsername }] : []));
}

/** État GitHub de chaque compte, pour la page Utilisateurs (owner). */
export function listMembersGithub(db: Db) {
  return db
    .select({ id: users.id, githubUsername: users.githubUsername, githubVerifiedAt: users.githubVerifiedAt, githubPublic: users.githubPublic })
    .from(users);
}
