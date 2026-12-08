import { getDb } from "@/db/client";
import { requireRole } from "@/lib/auth/guards";
import { confirmedSubscriptionsCsv } from "@/lib/subscriptions/queries";

export const dynamic = "force-dynamic";

// Export des abonnés confirmés : propriétaire uniquement, jamais en cache.
export async function GET() {
  await requireRole("owner");
  const csv = await confirmedSubscriptionsCsv(getDb());
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="abonnes-confirmes.csv"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
