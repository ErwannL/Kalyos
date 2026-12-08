import { withApi } from "@/lib/api/v1";
import { handleUnrealCrash } from "@/lib/crash/http";

// Variante avec la clé dans le chemin : sûre quand le client ajoute lui-même `?AppID=…` à DataRouterUrl.
export const dynamic = "force-dynamic";

export const POST = withApi(async (req, { params }: { params: Promise<{ gameSlug: string; key: string }> }) => {
  const { gameSlug, key } = await params;
  return handleUnrealCrash(req, gameSlug, key);
});
