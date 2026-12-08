import { withApi } from "@/lib/api/v1";
import { handleUnrealCrash } from "@/lib/crash/http";

// Cible de `DataRouterUrl` (Crash Reporter d'Unreal). Clé d'ingestion en `?key=`. Pas de cache, pas de CORS.
export const dynamic = "force-dynamic";

export const POST = withApi(async (req, { params }: { params: Promise<{ gameSlug: string }> }) => {
  const { gameSlug } = await params;
  return handleUnrealCrash(req, gameSlug);
});
