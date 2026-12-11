import { getDb } from "@/db/client";
import { sendWeeklySummary } from "@/lib/agents/admin/weekly";
import { checkCronAuth } from "@/lib/subscriptions/cron-auth";

export const dynamic = "force-dynamic";

// Appelée une seule fois par semaine (lundi 7 h UTC, vercel.json) : c'est cette fréquence qui garantit qu'un résumé
// n'est pas envoyé deux fois. Vercel envoie `Authorization: Bearer ${CRON_SECRET}`.
export async function GET(request: Request) {
  const status = checkCronAuth(request.headers.get("authorization"));
  if (status === 503) return Response.json({ error: "CRON_SECRET non configuré." }, { status: 503 });
  if (status === 401) return Response.json({ error: "Non autorisé." }, { status: 401 });
  const result = await sendWeeklySummary(getDb(), new Date());
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
