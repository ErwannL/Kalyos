import { z } from "zod";
import { GITHUB_REPO_RE } from "./repo";

/** Release telle que renvoyée par l'API REST et par les payloads de webhook (champs utilisés seulement). */
export const githubReleaseSchema = z.object({
  id: z.number().int().positive(),
  tag_name: z.string().min(1).max(255),
  name: z.string().nullish(),
  body: z.string().nullish(),
  html_url: z
    .string()
    .url()
    .refine((u) => u.startsWith("https://"), "html_url doit être en https."),
  draft: z.boolean(),
  prerelease: z.boolean(),
  published_at: z.string().datetime({ offset: true }).nullable(),
});
export type GithubRelease = z.infer<typeof githubReleaseSchema>;

export const githubReleaseListSchema = z.array(githubReleaseSchema);

export const releaseEventSchema = z.object({
  action: z.string(),
  release: githubReleaseSchema,
  repository: z.object({ full_name: z.string().regex(GITHUB_REPO_RE) }),
});
export type ReleaseEvent = z.infer<typeof releaseEventSchema>;

export const pingEventSchema = z.object({ zen: z.string().optional(), hook_id: z.number().optional() });

/** Release prête à être stockée. */
export type ReleaseValues = {
  githubReleaseId: number;
  tag: string;
  name: string;
  bodyMarkdown: string;
  htmlUrl: string;
  publishedAt: Date;
  prerelease: boolean;
};

/** Convertit une release GitHub ; null pour un brouillon ou une release sans date de publication. */
export function toReleaseValues(r: GithubRelease): ReleaseValues | null {
  if (r.draft || !r.published_at) return null;
  return {
    githubReleaseId: r.id,
    tag: r.tag_name,
    name: r.name?.trim() || r.tag_name,
    bodyMarkdown: r.body ?? "",
    htmlUrl: r.html_url,
    publishedAt: new Date(r.published_at),
    prerelease: r.prerelease,
  };
}

export const UPSERT_ACTIONS = ["published", "edited", "released"] as const;
export const DELETE_ACTIONS = ["deleted", "unpublished"] as const;

export type ReleasePlan =
  | { kind: "upsert"; values: ReleaseValues }
  | { kind: "delete"; githubReleaseId: number }
  | { kind: "ignore"; reason: string };

/** Traduit une action de webhook « release » en opération sur la base. */
export function planReleaseEvent(event: ReleaseEvent): ReleasePlan {
  if ((DELETE_ACTIONS as readonly string[]).includes(event.action)) {
    return { kind: "delete", githubReleaseId: event.release.id };
  }
  if ((UPSERT_ACTIONS as readonly string[]).includes(event.action)) {
    const values = toReleaseValues(event.release);
    return values ? { kind: "upsert", values } : { kind: "ignore", reason: "brouillon" };
  }
  return { kind: "ignore", reason: `action ${event.action}` };
}
