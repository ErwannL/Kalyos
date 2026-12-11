import { getDb } from "@/db/client";
import { purgeExpiredConversations } from "@/lib/agents/core/journal";
import { purgeExpiredCrashReports } from "@/lib/crash/retention";
import { getCrashStorage } from "@/lib/crash/storage";
import { checkCronAuth } from "@/lib/subscriptions/cron-auth";
import { purgeExpiredSubscriptions } from "@/lib/subscriptions/service";

export const dynamic = "force-dynamic";

// Appelée chaque jour par le cron (vercel.json). Vercel envoie `Authorization: Bearer ${CRON_SECRET}`.
export async function GET(request: Request) {
  const status = checkCronAuth(request.headers.get("authorization"));
  if (status === 503) return Response.json({ error: "CRON_SECRET non configuré." }, { status: 503 });
  if (status === 401) return Response.json({ error: "Non autorisé." }, { status: 401 });
  const db = getDb();
  const purged = await purgeExpiredSubscriptions(db);
  // Rétention des crash reports (CRASH_RETENTION_DAYS, 90 jours par défaut) : rapports, archives, groupes vides.
  // Une erreur ici ne doit pas faire échouer la purge des abonnements déjà faite.
  const crashes = await purgeExpiredCrashReports(db, getCrashStorage()).catch(() => null);
  // Rétention du journal des agents IA (AGENT_LOG_RETENTION_DAYS, 30 jours par défaut). Même règle : une erreur n'arrête rien.
  const agentConversationsPurged = await purgeExpiredConversations(db).catch(() => null);
  return Response.json({ purged, crashes, agentConversations: agentConversationsPurged }, { headers: { "Cache-Control": "no-store" } });
}
