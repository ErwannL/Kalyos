import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { users } from "@/db/schema";
import { verifyDummy, verifyPassword } from "./password";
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
  const { email, password } = parsed.data;
  const keys = ip ? [emailKey(email), ipKey(ip)] : [emailKey(email)];

  const retryAfter = await retryAfterSeconds(db, keys, now);
  if (retryAfter > 0) return { status: 429, retryAfter };

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  let ok = false;
  if (user) ok = await verifyPassword(user.passwordHash, password);
  else await verifyDummy(password);

  if (!user || !ok) {
    await recordFailure(db, keys, now);
    return { status: 401 };
  }
  await clearFailures(db, [emailKey(email)]);
  const { token, expiresAt } = await createSession(db, user.id, now);
  return { status: 200, token, expiresAt };
}
