import { getDb } from "@/db/client";
import { unsubscribe } from "@/lib/subscriptions/service";
import { isTokenShaped } from "@/lib/subscriptions/tokens";

export const dynamic = "force-dynamic";

// Désinscription « un clic » (RFC 8058) : POST avec le corps `List-Unsubscribe=One-Click`, émis par le client de messagerie.
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const body = await request.text().catch(() => "");
  if (!isTokenShaped(token) || new URLSearchParams(body).get("List-Unsubscribe") !== "One-Click") {
    return new Response("Requête invalide", { status: 400 });
  }
  await unsubscribe(getDb(), token);
  return new Response("OK", { status: 200, headers: { "Cache-Control": "no-store" } });
}
