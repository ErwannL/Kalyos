import { getDb } from "@/db/client";
import { checkCronAuth } from "@/lib/subscriptions/cron-auth";
import { purgeExpiredSubscriptions } from "@/lib/subscriptions/service";

export const dynamic = "force-dynamic";

// Appelée chaque jour par le cron (vercel.json). Vercel envoie `Authorization: Bearer ${CRON_SECRET}`.
export async function GET(request: Request) {
  const status = checkCronAuth(request.headers.get("authorization"));
  if (status === 503) return Response.json({ error: "CRON_SECRET non configuré." }, { status: 503 });
  if (status === 401) return Response.json({ error: "Non autorisé." }, { status: 401 });
  const purged = await purgeExpiredSubscriptions(getDb());
  return Response.json({ purged }, { headers: { "Cache-Control": "no-store" } });
}
