import { memoryMessages } from "@/lib/subscriptions/mailer/memory";

export const dynamic = "force-dynamic";

/**
 * Route de TEST : expose les derniers e-mails du MemoryMailer (MAILER=memory). Répond 404 sauf si
 * E2E_TEST_ROUTES=1, variable à ne JAMAIS définir en production (elle exposerait des liens de confirmation).
 */
export async function GET(request: Request) {
  if (process.env.E2E_TEST_ROUTES !== "1") return new Response("Introuvable", { status: 404 });
  const to = new URL(request.url).searchParams.get("to")?.toLowerCase();
  const messages = memoryMessages().filter((m) => !to || m.to === to);
  return Response.json({ messages }, { headers: { "Cache-Control": "no-store" } });
}
