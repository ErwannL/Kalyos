import { getDb } from "@/db/client";
import { ApiError, json, requirePlayerToken, withApi } from "@/lib/api/v1";
import { getLeaderboard } from "@/lib/platform/leaderboards";
import { keySchema, leaderboardQuerySchema, parseParam } from "@/lib/platform/validation";

type Ctx = { params: Promise<{ slug: string; key: string }> };

export const GET = withApi(async (req, { params }: Ctx) => {
  const { slug, key: rawKey } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  const key = parseParam(keySchema, rawKey);
  const sp = new URL(req.url).searchParams;
  const q = leaderboardQuerySchema.safeParse({
    limit: sp.get("limit") ?? undefined,
    around_me: sp.get("around_me") ?? undefined,
  });
  if (!q.success) throw new ApiError(400, "invalid_request", q.error.issues[0]?.message ?? "Paramètres invalides.");
  return json(
    await getLeaderboard(getDb(), game.id, key, player.id, {
      limit: q.data.limit,
      aroundMe: q.data.around_me === "true" || q.data.around_me === "1",
    }),
  );
});
