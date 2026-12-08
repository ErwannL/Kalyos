import type { Db } from "@/db/client";
import { planReleaseEvent, pingEventSchema, releaseEventSchema } from "./schemas";
import { verifySignature } from "./signature";
import { deleteReleaseByGithubId, findGameByRepo, upsertRelease } from "./store";

export const MAX_WEBHOOK_BYTES = 1024 * 1024;

export type WebhookResult = { status: number; body: { ok?: boolean; message: string }; revalidateSlug?: string };

const res = (status: number, message: string, revalidateSlug?: string): WebhookResult => ({
  status,
  body: { ok: status < 300, message },
  revalidateSlug,
});

/** Traite un webhook GitHub : signature, événement, écriture. Ne touche ni à Next ni au réseau. */
export async function handleGithubWebhook(args: {
  db: Db;
  secret: string | undefined;
  rawBody: string;
  signature: string | null;
  event: string | null;
}): Promise<WebhookResult> {
  const { db, secret, rawBody, signature, event } = args;
  if (!secret) return res(503, "Webhook non configuré.");
  if (!verifySignature(secret, rawBody, signature)) return res(401, "Signature invalide.");

  if (event === "ping") {
    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return res(400, "Corps JSON invalide.");
    }
    return pingEventSchema.safeParse(json).success ? res(200, "pong") : res(400, "Payload invalide.");
  }
  if (event !== "release") return res(202, "Événement ignoré.");

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return res(400, "Corps JSON invalide.");
  }
  const parsed = releaseEventSchema.safeParse(json);
  if (!parsed.success) return res(400, "Payload invalide.");

  const plan = planReleaseEvent(parsed.data);
  if (plan.kind === "ignore") return res(202, `Ignoré (${plan.reason}).`);

  const game = await findGameByRepo(db, parsed.data.repository.full_name);
  if (!game) return res(202, "Repo inconnu, ignoré.");

  if (plan.kind === "upsert") await upsertRelease(db, game.id, plan.values);
  else await deleteReleaseByGithubId(db, game.id, plan.githubReleaseId);
  return res(200, plan.kind === "upsert" ? "Release enregistrée." : "Release supprimée.", game.slug);
}
