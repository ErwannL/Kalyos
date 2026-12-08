import { getDb } from "@/db/client";
import { json, requirePlayerToken, withApi } from "@/lib/api/v1";
import { listSaves } from "@/lib/platform/saves";

type Ctx = { params: Promise<{ slug: string }> };

export const GET = withApi(async (req, { params }: Ctx) => {
  const { slug } = await params;
  const { player, game } = await requirePlayerToken(req, slug);
  return json({ saves: await listSaves(getDb(), player.id, game.id) });
});
