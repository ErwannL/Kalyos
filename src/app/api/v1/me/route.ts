import { json, requirePlayerToken, withApi } from "@/lib/api/v1";

export const GET = withApi(async (req) => {
  const { player, game, token } = await requirePlayerToken(req);
  return json({
    player: { id: player.id, display_name: player.displayName },
    game: { slug: game.slug, name: game.name },
    scope: token.scope,
    expires_at: token.expiresAt.toISOString(),
  });
});
