import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, releases } from "@/db/schema";
import { neutralizeMentions, releaseExcerpt, truncate } from "./text";

export const WEBHOOK_URL_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
export const ANNOUNCE_COLOR = 0x7c5cff;

/** URL du webhook de salon, ou null si absente ou invalide. */
export function releasesWebhookUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = env.DISCORD_RELEASES_WEBHOOK_URL?.trim();
  return url && WEBHOOK_URL_RE.test(url) ? url : null;
}

export function releaseEmbed(args: { gameName: string; tag: string; name: string; body: string; url: string; publishedAt: Date }) {
  const excerpt = releaseExcerpt(args.body, 1000);
  return {
    title: truncate(neutralizeMentions(`${args.gameName} ${args.tag}`), 256),
    url: args.url,
    description: excerpt || "Pas de notes de version.",
    color: ANNOUNCE_COLOR,
    fields: [{ name: "Version", value: truncate(neutralizeMentions(args.name || args.tag), 256), inline: true }],
    timestamp: args.publishedAt.toISOString(),
  };
}

/**
 * Annonce une release sur Discord, une seule fois : l'`announced_at` est posé atomiquement avant l'envoi
 * (deux livraisons simultanées ne peuvent pas annoncer deux fois) et remis à null si l'envoi échoue.
 * Ne lève jamais. Renvoie true si une annonce a été envoyée.
 */
export async function announceRelease(args: {
  db: Db;
  githubReleaseId: number;
  webhookUrl?: string | null;
  fetchImpl?: typeof fetch;
  now?: Date;
}): Promise<boolean> {
  const url = args.webhookUrl === undefined ? releasesWebhookUrl() : args.webhookUrl;
  if (!url || !WEBHOOK_URL_RE.test(url)) return false;
  const { db } = args;
  const now = args.now ?? new Date();
  try {
    const claimed = await db
      .update(releases)
      .set({ announcedAt: now })
      .where(and(eq(releases.githubReleaseId, args.githubReleaseId), isNull(releases.announcedAt), eq(releases.prerelease, false)))
      .returning();
    const rel = claimed[0];
    if (!rel) return false;
    const [game] = await db.select({ name: games.name }).from(games).where(eq(games.id, rel.gameId)).limit(1);
    const embed = releaseEmbed({
      gameName: game?.name ?? "Kalyos",
      tag: rel.tag,
      name: rel.name,
      body: rel.bodyMarkdown,
      url: rel.htmlUrl,
      publishedAt: rel.publishedAt,
    });
    let ok = false;
    try {
      const res = await (args.fetchImpl ?? fetch)(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "Kalyos", embeds: [embed], allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
      ok = res.ok;
      if (!ok) console.error(`Discord : annonce de release refusée (HTTP ${res.status}).`);
    } catch (e) {
      console.error("Discord : annonce de release en échec.", e instanceof Error ? e.name : "inconnue");
    }
    if (!ok) {
      await db.update(releases).set({ announcedAt: null }).where(eq(releases.id, rel.id));
      return false;
    }
    return true;
  } catch (e) {
    console.error("Discord : annonce de release en erreur.", e instanceof Error ? e.name : "inconnue");
    return false;
  }
}
