import { adminT } from "@/i18n/admin";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { getCrashReport } from "@/lib/crash/queries";
import { getCrashStorage } from "@/lib/crash/storage";

export const dynamic = "force-dynamic";

// Téléchargement de l'archive brute : session staff obligatoire, jamais en cache, jamais en ligne.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const report = await getCrashReport(getDb(), id);
  const storage = getCrashStorage();
  const bytes = report?.storageKey && storage ? await storage.read(report.storageKey) : null;
  if (!report || !bytes) return new Response(adminT(user.locale).crashes.notFoundReport, { status: 404 });
  const safeName = (report.crashGuid ?? report.id).replace(/[^A-Za-z0-9_.-]/g, "_");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes.length),
      "Content-Disposition": `attachment; filename="crash-${safeName}.cr1"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
