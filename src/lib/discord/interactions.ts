import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { games, releases } from "@/db/schema";
import { activePlayers, crashCountSince, newPlayersByDay, releaseStatuses } from "@/lib/dashboard/queries";
import { hitRateLimit } from "@/lib/platform/rate-limit";
import type { BugTracker } from "@/lib/orqea/types";
import { cleanText, neutralizeMentions, truncate } from "./text";

export const BUG_LIMIT_MAX = 5;
export const BUG_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const bugLimitKey = (discordUserId: string) => `discord-bug:${discordUserId}`;
export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 2000;
const EPHEMERAL = 64;
const COLOR = 0x7c5cff;
const NO_MENTIONS = { parse: [] as string[] };

export type DiscordResponse = { type: number; data?: Record<string, unknown> };

const optionSchema = z.object({
  name: z.string(),
  type: z.number().optional(),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  focused: z.boolean().optional(),
});
const userSchema = z.object({ id: z.string().min(1).max(32), username: z.string().max(100).optional(), global_name: z.string().max(100).nullish() });
export const interactionSchema = z.object({
  type: z.number().int(),
  data: z.object({ name: z.string().optional(), options: z.array(optionSchema).max(25).optional() }).optional(),
  member: z.object({ user: userSchema }).optional(),
  user: userSchema.optional(),
});
export type Interaction = z.infer<typeof interactionSchema>;

const message = (content: string, ephemeral = true): DiscordResponse => ({
  type: 4,
  data: { content: neutralizeMentions(content), flags: ephemeral ? EPHEMERAL : undefined, allowed_mentions: NO_MENTIONS },
});
const embedMessage = (embed: Record<string, unknown>, ephemeral = false): DiscordResponse => ({
  type: 4,
  data: { embeds: [embed], flags: ephemeral ? EPHEMERAL : undefined, allowed_mentions: NO_MENTIONS },
});

function opt(i: Interaction, name: string): string | undefined {
  const o = i.data?.options?.find((x) => x.name === name);
  return typeof o?.value === "string" ? o.value : undefined;
}

async function findGame(db: Db, slug: string) {
  const [g] = await db.select({ id: games.id, slug: games.slug, name: games.name }).from(games).where(eq(games.slug, slug)).limit(1);
  return g ?? null;
}
const findPublishedGame = async (db: Db, slug: string) => {
  const g = await findGame(db, slug);
  if (!g) return null;
  const [p] = await db.select({ published: games.published }).from(games).where(eq(games.id, g.id)).limit(1);
  return p?.published ? g : null;
};

const dateStr = (d: Date) => d.toISOString().slice(0, 10);

async function statsCommand(db: Db, i: Interaction, now: Date): Promise<DiscordResponse> {
  const slug = opt(i, "jeu");
  let game: { id: string; name: string } | null = null;
  if (slug) {
    game = await findPublishedGame(db, slug);
    if (!game) return message("Jeu introuvable.");
  }
  const f = { gameId: game?.id, now };
  const [active, newByDay, crashes7, rel] = await Promise.all([
    activePlayers(db, f),
    newPlayersByDay(db, f),
    crashCountSince(db, f, 7),
    releaseStatuses(db, f),
  ]);
  const new7 = newByDay.slice(-7).reduce((a, d) => a + d.count, 0);
  const latest = rel
    .filter((r) => r.tag && !r.prerelease)
    .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))[0];
  return embedMessage({
    title: `Statistiques${game ? ` · ${neutralizeMentions(game.name)}` : " · tous les jeux"}`,
    color: COLOR,
    fields: [
      { name: "Joueurs actifs 24 h", value: String(active.d1), inline: true },
      { name: "Joueurs actifs 7 j", value: String(active.d7), inline: true },
      { name: "Nouveaux joueurs 7 j", value: String(new7), inline: true },
      { name: "Crashs 7 j", value: String(crashes7), inline: true },
      {
        name: "Dernière release",
        value: latest ? neutralizeMentions(`${latest.gameName} ${latest.tag} (${dateStr(latest.publishedAt!)})`) : "Aucune",
        inline: true,
      },
    ],
    timestamp: now.toISOString(),
  });
}

async function releaseCommand(db: Db, i: Interaction): Promise<DiscordResponse> {
  const slug = opt(i, "jeu");
  let game: { id: string; name: string } | null = null;
  if (slug) {
    game = await findPublishedGame(db, slug);
    if (!game) return message("Jeu introuvable.");
  }
  const rows = await db
    .select({ tag: releases.tag, name: releases.name, htmlUrl: releases.htmlUrl, publishedAt: releases.publishedAt, prerelease: releases.prerelease, gameName: games.name, gameId: games.id, published: games.published })
    .from(releases)
    .innerJoin(games, eq(games.id, releases.gameId));
  const best = rows
    .filter((r) => !r.prerelease && r.published && (!game || r.gameId === game.id))
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())[0];
  if (!best) return message(game ? `Aucune release pour ${game.name}.` : "Aucune release publiée.");
  return embedMessage({
    title: neutralizeMentions(`${best.gameName} ${best.tag}`),
    url: best.htmlUrl,
    color: COLOR,
    fields: [{ name: "Publiée le", value: dateStr(best.publishedAt), inline: true }],
  });
}

async function bugCommand(db: Db, i: Interaction, tracker: BugTracker, now: Date): Promise<DiscordResponse> {
  const user = i.member?.user ?? i.user;
  if (!user) return message("Utilisateur Discord introuvable.");
  const title = cleanText(opt(i, "titre") ?? "");
  const description = cleanText(opt(i, "description") ?? "");
  const version = cleanText(opt(i, "version") ?? "").slice(0, 50) || null;
  if (!title || !description) return message("Le titre et la description sont obligatoires.");
  if (Array.from(title).length > TITLE_MAX) return message(`Le titre ne doit pas dépasser ${TITLE_MAX} caractères.`);
  if (Array.from(description).length > DESCRIPTION_MAX) return message(`La description ne doit pas dépasser ${DESCRIPTION_MAX} caractères.`);
  const game = await findPublishedGame(db, opt(i, "jeu") ?? "");
  if (!game) return message("Jeu introuvable : choisissez-en un dans la liste.");

  const wait = await hitRateLimit(db, bugLimitKey(user.id), BUG_LIMIT_MAX, BUG_LIMIT_WINDOW_MS, now);
  if (wait > 0) return message(`Trop de signalements : réessayez dans ${Math.ceil(wait / 60)} min.`);

  const author = truncate(cleanText(user.global_name || user.username || "inconnu"), 80) || "inconnu";
  try {
    const created = await tracker.createBug({ title, description, gameName: game.name, gameId: game.id, author, version });
    const ref = created.url ? created.url : `n° ${created.id}`;
    const where = created.backend === "orqea" ? "carte Orqea" : "signalement enregistré";
    return message(`Merci ! Bug transmis (${where} ${ref}).`);
  } catch (e) {
    console.error("Discord /bug : échec de l'enregistrement.", e instanceof Error ? e.name : "inconnue");
    return message("Impossible d'enregistrer le bug pour le moment, réessayez plus tard.");
  }
}

async function autocomplete(db: Db, i: Interaction): Promise<DiscordResponse> {
  const focused = i.data?.options?.find((o) => o.focused);
  const q = typeof focused?.value === "string" ? focused.value.trim().toLowerCase() : "";
  const rows = await db.select({ slug: games.slug, name: games.name }).from(games).where(eq(games.published, true)).orderBy(games.sortOrder, games.name);
  const choices = rows
    .filter((g) => !q || g.name.toLowerCase().includes(q) || g.slug.includes(q))
    .slice(0, 25)
    .map((g) => ({ name: truncate(g.name, 100), value: g.slug }));
  return { type: 8, data: { choices } };
}

/** Traite une interaction déjà authentifiée (signature vérifiée par l'appelant). Ne lève pas. */
export async function handleInteraction(args: { db: Db; body: unknown; tracker: BugTracker; now?: Date }): Promise<DiscordResponse> {
  const { db, tracker } = args;
  const now = args.now ?? new Date();
  const parsed = interactionSchema.safeParse(args.body);
  if (!parsed.success) return message("Requête non reconnue.");
  const i = parsed.data;
  if (i.type === 1) return { type: 1 };
  try {
    if (i.type === 4) return await autocomplete(db, i);
    if (i.type !== 2) return message("Interaction non prise en charge.");
    switch (i.data?.name) {
      case "stats":
        return await statsCommand(db, i, now);
      case "release":
        return await releaseCommand(db, i);
      case "bug":
        return await bugCommand(db, i, tracker, now);
      default:
        return message("Commande inconnue.");
    }
  } catch (e) {
    console.error("Discord : erreur de commande.", e instanceof Error ? e.name : "inconnue");
    return message("Une erreur est survenue, réessayez plus tard.");
  }
}
