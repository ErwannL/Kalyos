import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { recordAudit } from "@/lib/audit";
import { confirmedSubscriptionsExport } from "@/lib/subscriptions/queries";

export const dynamic = "force-dynamic";

// Export des abonnés confirmés : propriétaire uniquement, jamais en cache.
export async function GET() {
  const user = await requireRole("owner");
  const db = getDb();
  const { csv, rowCount } = await confirmedSubscriptionsExport(db);
  // Journal des consultations : si l'écriture échoue, l'export n'est pas livré.
  await recordAudit(db, { userId: user.id, action: "export_csv", target: "subscriptions_csv", rowCount });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="abonnes-confirmes.csv"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
