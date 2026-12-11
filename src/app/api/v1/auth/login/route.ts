import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getDb } from "@/db/client";
import { games } from "@/db/schema";
import { ApiError, json, readJsonBody, withApi } from "@/lib/api/v1";
import { clientIp } from "@/lib/auth/origin";
import { authenticatePlayer } from "@/lib/players/accounts";
import { createApiToken } from "@/lib/players/tokens";
import { apiLoginSchema } from "@/lib/players/validation";

const MAX_LOGIN_BODY_BYTES = 4096;

// Corps : `{ login, password, game }`, `login` = e-mail OU pseudo (`email` reste accepté pour les clients existants).
export const POST = withApi(async (req) => {
  // Route publique : corps borné avant tout traitement.
  const body = await readJsonBody(req, MAX_LOGIN_BODY_BYTES);
  const parsed = apiLoginSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, "invalid_request", parsed.error.issues[0]?.message ?? "Requête invalide.");
  }
  const db = getDb();
  const [game] = await db.select().from(games).where(eq(games.slug, parsed.data.game)).limit(1);
  if (!game || !game.published) throw new ApiError(400, "invalid_game", "Jeu inconnu ou non publié.");

  const h = await headers();
  const result = await authenticatePlayer(db, parsed.data, clientIp((n) => h.get(n)));
  if (result.status === 429) {
    throw new ApiError(429, "rate_limited", "Trop de tentatives. Réessayez plus tard.", {
      "Retry-After": String(result.retryAfter),
    });
  }
  if (result.status !== 200) throw new ApiError(401, "invalid_credentials", "Identifiant (e-mail ou pseudo) ou mot de passe incorrect.");

  const { token, expiresAt } = await createApiToken(db, { playerId: result.player.id, gameId: game.id });
  return json({
    access_token: token,
    token_type: "Bearer",
    expires_at: expiresAt.toISOString(),
    player: { id: result.player.id, username: result.player.username, display_name: result.player.displayName },
  });
});
