import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getDb, type Db } from "@/db/client";
import { SESSION_COOKIE, getSessionUser } from "@/lib/auth/session";
import { PLAYER_COOKIE, getPlayerBySession } from "@/lib/players/sessions";
import { retentionDays } from "./quotas";
import type { AgentAudience, Principal } from "./types";

export { principalKey } from "./principal-key";

/** Cookie fonctionnel du visiteur anonyme : 32 octets aléatoires, aucune donnée personnelle. */
export const AGENT_COOKIE = "kalyos_agent";

/** Forme attendue de la valeur du cookie (32 octets en base64url) : toute autre valeur est ignorée. */
const VISITOR_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const hashVisitorToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export interface PrincipalInputs {
  db: Db;
  playerToken?: string;
  staffToken?: string;
  visitorToken?: string;
}

/**
 * Résolution pure du principal à partir des jetons de cookies (testable sans Next).
 * `public` : joueur si session joueur valide, sinon visiteur si le cookie anonyme est valide, sinon `null` ;
 * une session staff ne donne RIEN à un agent public. `staff` : compte staff, sinon `null`.
 */
export async function resolvePrincipalFrom(inputs: PrincipalInputs, audience: AgentAudience): Promise<Principal | null> {
  if (audience === "staff") {
    const user = await getSessionUser(inputs.db, inputs.staffToken);
    return user ? { kind: "staff", userId: user.id, role: user.role, name: user.name } : null;
  }
  const player = await getPlayerBySession(inputs.db, inputs.playerToken);
  if (player) return { kind: "player", playerId: player.id, displayName: player.displayName };
  if (inputs.visitorToken && VISITOR_TOKEN.test(inputs.visitorToken)) {
    return { kind: "visitor", visitorId: hashVisitorToken(inputs.visitorToken) };
  }
  return null;
}

/**
 * Principal de la requête courante (cookies Next). Pour un agent public sans session joueur ni cookie anonyme,
 * `createVisitor: true` pose le cookie `kalyos_agent` (à la première question seulement) ; sinon renvoie `null`.
 */
export async function resolvePrincipal(
  audience: AgentAudience,
  opts: { createVisitor?: boolean } = {},
): Promise<Principal | null> {
  const jar = await cookies();
  const principal = await resolvePrincipalFrom(
    {
      db: getDb(),
      playerToken: jar.get(PLAYER_COOKIE)?.value,
      staffToken: jar.get(SESSION_COOKIE)?.value,
      visitorToken: jar.get(AGENT_COOKIE)?.value,
    },
    audience,
  );
  if (principal || audience !== "public" || !opts.createVisitor) return principal;

  const token = randomBytes(32).toString("base64url");
  jar.set(AGENT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: retentionDays() * 24 * 60 * 60,
  });
  return { kind: "visitor", visitorId: hashVisitorToken(token) };
}
