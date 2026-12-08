import { getDb } from "@/db/client";
import { json, requirePlayerToken, withApi } from "@/lib/api/v1";
import { unlockAchievement } from "@/lib/platform/achievements";
import { keySchema, parseParam } from "@/lib/platform/validation";

type Ctx = { params: Promise<{ slug: string; key: string }> };

export const POST = withApi(async (req, { params }: Ctx) => {
  const { slug, key: rawKey } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  const key = parseParam(keySchema, rawKey);
  return json(await unlockAchievement(getDb(), player.id, game.id, key));
});
