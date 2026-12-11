import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { users } from "@/db/schema";
import { hashPassword, isScryptHash, verifyDummy, verifyPassword } from "./password";
import { clearFailures, emailKey, ipKey, recordFailure, retryAfterSeconds } from "./rate-limit";
import { createSession } from "./session";
import { loginSchema } from "./validation";

export type LoginResult =
  | { status: 200; token: string; expiresAt: Date }
  | { status: 400 | 401 }
  | { status: 429; retryAfter: number };

export async function attemptLogin(db: Db, input: unknown, ip: string | null, now = new Date()): Promise<LoginResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { status: 400 };
  const { identifier, password } = parsed.data;
  const keys = ip ? [emailKey(identifier), ipKey(ip)] : [emailKey(identifier)];

  const retryAfter = await retryAfterSeconds(db, keys, now);
  if (retryAfter > 0) return { status: 429, retryAfter };

  // Adresse e-mail, sinon nom (sans casse) : un nom porté par plusieurs comptes ne permet pas de se connecter.
  let user: typeof users.$inferSelect | undefined;
  if (identifier.includes("@")) [user] = await db.select().from(users).where(eq(users.email, identifier)).limit(1);
  else {
    const byName = await db.select().from(users).where(sql`lower(${users.name}) = ${identifier}`).limit(2);
    user = byName.length === 1 ? byName[0] : undefined;
  }
  let ok = false;
  if (user) ok = await verifyPassword(user.passwordHash, password);
  else await verifyDummy(password);

  if (!user || !ok) {
    await recordFailure(db, keys, now);
    return { status: 401 };
  }
  await clearFailures(db, [emailKey(identifier)]);
  // Hash repris d'Ascendrya (scrypt) : réécrit en argon2id dès la première connexion réussie.
  if (isScryptHash(user.passwordHash)) {
    await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, user.id));
  }
  const { token, expiresAt } = await createSession(db, user.id, now);
  return { status: 200, token, expiresAt };
}
