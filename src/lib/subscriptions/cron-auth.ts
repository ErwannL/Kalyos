import { createHash, timingSafeEqual } from "node:crypto";

const digest = (v: string) => createHash("sha256").update(v).digest();

/** Vérifie `Authorization: Bearer <CRON_SECRET>` en temps constant. 503 si le secret n'est pas défini. */
export function checkCronAuth(authorization: string | null, secret = process.env.CRON_SECRET): 200 | 401 | 503 {
  if (!secret) return 503;
  const m = /^Bearer (.+)$/.exec(authorization ?? "");
  if (!m || !timingSafeEqual(digest(m[1]!), digest(secret))) return 401;
  return 200;
}
