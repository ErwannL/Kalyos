/**
 * Outils « mes données » : ils ne lisent QUE `ctx.principal.playerId`. Aucun ne prend d'identifiant, d'e-mail ou de pseudo en entrée.
 * Rattachement des abonnements : `subscriptions.player_id`, jamais l'e-mail (l'adresse d'un compte n'est pas vérifiée).
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { cloudSaves, games, playerLinks, subscriptions } from "@/db/schema";
import { listPublishedGames } from "@/lib/content/games";
import { defineTool } from "../../core/tool";
import type { ToolContext } from "../../core/types";
import { internalSource } from "./shared";

/** Identifiant du joueur connecté, lu dans la session. L'accès "player" a déjà été contrôlé avant `run`. */
function sessionPlayerId(ctx: ToolContext): string {
  if (ctx.principal.kind !== "player") throw new Error("principal non joueur");
  return ctx.principal.playerId;
}

const accountSource = (ctx: ToolContext) => internalSource(ctx.lang, "account", ctx.lang === "fr" ? "Mon compte" : "My account", "/compte");
const UNLISTED_GAME = { fr: "jeu non encore annoncé", en: "game not announced yet" } as const;
const MAX_ROWS = 50;

export const getMyPreregistrations = defineTool({
  name: "getMyPreregistrations",
  description:
    "Abonnements et préinscriptions rattachés au compte de la personne connectée (newsletter du studio ou préinscription à un jeu, confirmés ou en attente de confirmation par e-mail), " +
    "et les jeux liés à son compte. À appeler quand la personne demande à quoi elle est inscrite ou abonnée. Ne fonctionne que si elle est connectée.",
  input: z.object({}),
  access: "player",
  async run(_input, ctx) {
    const playerId = sessionPlayerId(ctx);
    const rows = await ctx.db
      .select({
        gameId: subscriptions.gameId,
        gameName: games.name,
        gamePublished: games.published,
        confirmedAt: subscriptions.confirmedAt,
        consentAt: subscriptions.consentAt,
      })
      .from(subscriptions)
      .leftJoin(games, eq(games.id, subscriptions.gameId))
      .where(eq(subscriptions.playerId, playerId))
      .orderBy(asc(subscriptions.createdAt), asc(subscriptions.id))
      .limit(MAX_ROWS);
    const subs = rows.map((r) => ({
      list: r.gameId === null ? "newsletter" : "game",
      name: r.gameId === null ? (ctx.lang === "fr" ? "newsletter du studio" : "studio newsletter") : r.gamePublished ? r.gameName : UNLISTED_GAME[ctx.lang],
      confirmed: r.confirmedAt !== null,
      requestedOn: r.consentAt.toISOString().slice(0, 10),
      confirmedOn: r.confirmedAt ? r.confirmedAt.toISOString().slice(0, 10) : null,
    }));

    const linkRows = await ctx.db
      .select({ slug: playerLinks.gameSlug, linkedAt: playerLinks.createdAt })
      .from(playerLinks)
      .where(eq(playerLinks.playerId, playerId))
      .orderBy(asc(playerLinks.createdAt))
      .limit(MAX_ROWS);
    const published = new Map((await listPublishedGames(ctx.db)).map((g) => [g.slug, g.name]));
    // Un jeu non publié n'est pas nommé : on ne montre jamais plus que le site.
    const linkedGames = linkRows.filter((l) => published.has(l.slug)).map((l) => ({ game: published.get(l.slug)!, linkedAt: l.linkedAt.toISOString().slice(0, 10) }));

    return { data: { subscriptions: subs, linkedGames }, sources: [accountSource(ctx)] };
  },
});

export const getMySaves = defineTool({
  name: "getMySaves",
  description:
    "Sauvegardes cloud de la personne connectée : jeu, emplacement, version, date et taille en octets (jamais le contenu des sauvegardes). " +
    "À appeler quand la personne demande ses sauvegardes ou sa progression enregistrée. Ne fonctionne que si elle est connectée.",
  input: z.object({}),
  access: "player",
  async run(_input, ctx) {
    const playerId = sessionPlayerId(ctx);
    // Colonnes explicites : ni `data` (le contenu) ni `checksum` ne sont sélectionnés. La taille est calculée en base.
    const rows = await ctx.db
      .select({
        game: games.name,
        slot: cloudSaves.slot,
        version: cloudSaves.version,
        updatedAt: cloudSaves.updatedAt,
        sizeBytes: sql<number>`length(cast(${cloudSaves.data} as blob))`,
      })
      .from(cloudSaves)
      .innerJoin(games, eq(games.id, cloudSaves.gameId))
      .where(and(eq(cloudSaves.playerId, playerId), eq(games.published, true)))
      .orderBy(asc(games.name), asc(cloudSaves.slot))
      .limit(MAX_ROWS);
    const saves = rows.map((r) => ({ game: r.game, slot: r.slot, version: r.version, updatedAt: r.updatedAt.toISOString(), sizeBytes: Number(r.sizeBytes) }));
    return { data: { count: saves.length, saves }, sources: [accountSource(ctx)] };
  },
});
