import { getDb } from "@/db/client";
import { ApiError, extractBearer, json, readJsonBody, requirePlayerToken, withApi } from "@/lib/api/v1";
import { CRASH_GAME_LIMIT, authenticateIngest, enforce } from "@/lib/crash/http";
import {
  MAX_TELEMETRY_BODY_BYTES,
  recordTelemetry,
  telemetryBodySchema,
} from "@/lib/crash/telemetry";

// Jeton joueur facultatif (Bearer, émis pour ce jeu) ; sans jeton, clé d'ingestion du jeu (`?key=` ou `X-Kalyos-Key`).
// Le joueur n'est utilisé que pour l'authentification : aucun identifiant n'est stocké avec les compteurs.
export const POST = withApi(async (req, { params }: { params: Promise<{ slug: string }> }) => {
  const { slug } = await params;
  const db = getDb();
  let gameId: string;
  if (extractBearer(req)) {
    const { game, player } = await requirePlayerToken(req, slug);
    await enforce(db, `telemetry-player:${player.id}`, { max: 60, windowMs: 60 * 1000 });
    gameId = game.id;
  } else {
    gameId = (await authenticateIngest(db, req, "telemetry", slug)).id;
  }
  await enforce(db, `telemetry-game:${gameId}`, CRASH_GAME_LIMIT);
  const parsed = telemetryBodySchema.safeParse(await readJsonBody(req, MAX_TELEMETRY_BODY_BYTES));
  if (!parsed.success) throw new ApiError(400, "invalid_request", parsed.error.issues[0]?.message ?? "Requête invalide.");
  const accepted = await recordTelemetry(db, gameId, parsed.data);
  return json({ accepted });
});
