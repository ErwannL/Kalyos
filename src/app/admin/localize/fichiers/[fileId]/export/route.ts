import { localizeAdminMessage } from "@/i18n/admin";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/content/errors";
import { exportFileContent } from "@/lib/localize/service";

export const dynamic = "force-dynamic";

// Export : l'original avec seulement les cibles remplacées (BOM et fins de ligne conservés).
export async function GET(_req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const user = await requireUser();
  const { fileId } = await params;
  try {
    const out = await exportFileContent(getDb(), fileId);
    const filename = out.name.replace(/[^A-Za-z0-9._-]/g, "_");
    return new Response(new TextEncoder().encode(out.content), {
      headers: {
        "Content-Type": out.format === "csv" ? "text/csv; charset=utf-8" : "text/x-gettext-translation; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof NotFoundError) return new Response(localizeAdminMessage(user.locale, e.message), { status: 404 });
    throw e;
  }
}
