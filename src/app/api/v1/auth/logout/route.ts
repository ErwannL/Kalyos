import { getDb } from "@/db/client";
import { requirePlayerToken, withApi } from "@/lib/api/v1";
import { revokeApiToken } from "@/lib/players/tokens";

/** Révoque le jeton présenté ; les autres jetons du joueur restent valables. */
export const POST = withApi(async (req) => {
  const { token } = await requirePlayerToken(req);
  await revokeApiToken(getDb(), token.id);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
