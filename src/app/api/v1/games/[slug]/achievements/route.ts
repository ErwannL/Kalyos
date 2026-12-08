import { getDb } from "@/db/client";
import { json, requirePlayerToken, withApi } from "@/lib/api/v1";
import { listAchievements } from "@/lib/platform/achievements";

type Ctx = { params: Promise<{ slug: string }> };

export const GET = withApi(async (req, { params }: Ctx) => {
  const { slug } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  return json({ achievements: await listAchievements(getDb(), player.id, game.id) });
});
