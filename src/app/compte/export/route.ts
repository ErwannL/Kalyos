import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { exportPlayerData } from "@/lib/players/accounts";
import { PLAYER_COOKIE, getPlayerBySession } from "@/lib/players/sessions";

export const dynamic = "force-dynamic";

/** Export RGPD : JSON téléchargeable de toutes les données du joueur connecté. */
export async function GET() {
  const db = getDb();
  const player = await getPlayerBySession(db, (await cookies()).get(PLAYER_COOKIE)?.value);
  if (!player) return new Response("Non connecté.", { status: 401, headers: { "Cache-Control": "no-store" } });
  const data = await exportPlayerData(db, player.id);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="kalyos-mes-donnees.json"',
      "Cache-Control": "no-store",
    },
  });
}
