import type { Db } from "@/db/client";
import { announceRelease } from "@/lib/discord/announce";
import { planReleaseEvent, pingEventSchema, releaseEventSchema } from "./schemas";
import { verifySignature } from "./signature";
import { SYSTEM_ACTORS } from "@/lib/history";
import { deleteReleaseWithHistory, upsertReleaseWithHistory } from "@/lib/history/content";
import { findGameByRepo } from "./store";

export const MAX_WEBHOOK_BYTES = 1024 * 1024;

const WEBHOOK = { actor: SYSTEM_ACTORS.github, via: "webhook" as const };

export type WebhookResult = { status: number; body: { ok?: boolean; message: string }; revalidateSlug?: string };

const res = (status: number, message: string, revalidateSlug?: string): WebhookResult => ({
  status,
  body: { ok: status < 300, message },
  revalidateSlug,
});

/** SHA du tag si le payload le donne, sinon `target_commitish` (branche ou SHA), sinon la branche par défaut. */
export function releaseHeadRef(json: unknown): string {
  const o = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const release = o(o(json).release);
  for (const k of ["tag_sha", "target_commitish"]) {
    const v = release[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  const def = o(o(json).repository).default_branch;
  return typeof def === "string" && def.trim() ? def.trim() : "HEAD";
}

/** Traite un webhook GitHub : signature, événement, écriture. Ne touche ni à Next ni au réseau. */
export async function handleGithubWebhook(args: {
  db: Db;
  secret: string | undefined;
  rawBody: string;
  signature: string | null;
  event: string | null;
  /** Annonce Discord (injectable pour les tests) ; ne doit jamais faire échouer le webhook. */
  announce?: (githubReleaseId: number) => Promise<unknown>;
  /**
   * Audit automatique du repo (injectable). À la publication d'une release (prereleases comprises) d'un repo lié à un jeu.
   * Doit rendre la main vite (la route le planifie avec `after()`) ; toute erreur est journalisée sans changer la réponse.
   */
  autoAudit?: (repo: string, headSha: string) => Promise<unknown>;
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

  if (plan.kind === "upsert") {
    // Journalisée dans l'historique au nom de « GitHub (webhook) ».
    await upsertReleaseWithHistory(db, WEBHOOK, game.id, plan.values);
    // Annonce seulement à la publication d'une release stable (pas sur `edited`) ; idempotente via announced_at.
    if ((parsed.data.action === "published" || parsed.data.action === "released") && !plan.values.prerelease) {
      try {
        await (args.announce ?? ((id: number) => announceRelease({ db, githubReleaseId: id })))(plan.values.githubReleaseId);
      } catch (e) {
        console.error("Annonce Discord en échec.", e instanceof Error ? e.name : "inconnue");
      }
    }
    if ((parsed.data.action === "published" || parsed.data.action === "released") && args.autoAudit) {
      try {
        await args.autoAudit(parsed.data.repository.full_name, releaseHeadRef(json));
      } catch (e) {
        console.error("Audit automatique de release en échec.", e instanceof Error ? e.name : "inconnue");
      }
    }
  } else await deleteReleaseWithHistory(db, WEBHOOK, game.id, plan.githubReleaseId);
  return res(200, plan.kind === "upsert" ? "Release enregistrée." : "Release supprimée.", game.slug);
}
