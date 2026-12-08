import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { ApiError, json, readJsonBody, requirePlayerToken, withApi } from "@/lib/api/v1";
import { submitScore } from "@/lib/platform/leaderboards";
import { keySchema, parseParam, submitScoreSchema } from "@/lib/platform/validation";

type Ctx = { params: Promise<{ slug: string; key: string }> };

export const POST = withApi(async (req, { params }: Ctx) => {
  const { slug, key: rawKey } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  const key = parseParam(keySchema, rawKey);
  const body = await readJsonBody(req, 1024);
  const parsed = submitScoreSchema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "invalid_request", parsed.error.issues[0]?.message ?? "Requête invalide.");
  const result = await submitScore(getDb(), game.id, key, player.id, parsed.data.score);
  // Le top 10 de la page publique du jeu change : on la régénère.
  if (result.improved) revalidatePath(`/jeux/${game.slug}`);
  return json(result);
});
