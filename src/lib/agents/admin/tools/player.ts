import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { cloudSaves, playerAchievements, playerLinks, players, subscriptions, games } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import type { ToolResult } from "@/lib/agents/core/types";
import { adminTool, requireStaff } from "../spec";

/** « jean.dupont@exemple.fr » → « j***@exemple.fr » : assez pour confirmer une identité au support, pas pour la copier. */
export function maskEmail(e: string | null): string | null {
  if (!e) return null;
  const [local, domain] = e.split("@");
  if (!local || !domain) return "***";
  return `${local[0]}***@${domain}`;
}

/**
 * lookupPlayer : fiche d'UN joueur précis, pour une demande de support. Réservé au propriétaire (comme l'affichage en
 * clair des préinscriptions), sur identifiant EXACT (pseudo ou e-mail complet : pas de recherche partielle, donc pas
 * d'énumération), avec un motif obligatoire. Chaque consultation est inscrite au journal des consultations (RGPD).
 * Jamais d'export : au plus une fiche par appel, e-mail masqué.
 */
export const lookupPlayer = adminTool({
  name: "lookupPlayer",
  description:
    "Fiche d'un joueur précis pour une demande de support (propriétaire uniquement) : pseudo, date de création, jeux liés, nombre de sauvegardes, " +
    "succès, inscriptions. Identifiant EXACT (pseudo ou e-mail complet) et motif de support obligatoires. N'utilise cet outil que si la question " +
    "le justifie (problème d'un joueur nommé) ; jamais pour lister ou exporter des joueurs. La consultation est journalisée.",
  input: z.object({
    identifier: z.string().trim().min(2).max(200).describe("Pseudo exact ou adresse e-mail complète du joueur."),
    reason: z.string().trim().min(10).max(300).describe("Motif de support, ex. « le joueur signale une sauvegarde perdue »."),
  }),
  access: "staff",
  roles: ["owner"],
  async run(input, ctx): Promise<ToolResult> {
    const staff = requireStaff(ctx, ["owner"]);
    const id = input.identifier.trim();
    const byEmail = id.includes("@");
    const [p] = await ctx.db
      .select({ id: players.id, username: players.username, displayName: players.displayName, email: players.email, createdAt: players.createdAt, deletedAt: players.deletedAt })
      .from(players)
      .where(byEmail ? eq(players.email, id.toLowerCase()) : sql`lower(${players.username}) = ${id.toLowerCase()}`)
      .limit(1);
    // La recherche elle-même est une consultation : journalisée même sans résultat (nombre de lignes = 0).
    await recordAudit(ctx.db, { userId: staff.userId, action: "agent_player_lookup", target: p ? `player:${p.id}` : "player", rowCount: p ? 1 : 0 }, ctx.now);
    if (!p || p.deletedAt) return { data: { found: false, note: "Aucun joueur actif avec cet identifiant exact." } };

    const linked = await ctx.db.select({ game: playerLinks.gameSlug, since: playerLinks.createdAt }).from(playerLinks).where(eq(playerLinks.playerId, p.id));
    const saves = await ctx.db
      .select({ game: games.name, slots: sql<number>`count(*)`.mapWith(Number), lastUpdate: sql<number>`max(${cloudSaves.updatedAt})`.mapWith(Number) })
      .from(cloudSaves)
      .innerJoin(games, eq(games.id, cloudSaves.gameId))
      .where(eq(cloudSaves.playerId, p.id))
      .groupBy(games.name);
    const [ach] = await ctx.db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(playerAchievements).where(eq(playerAchievements.playerId, p.id));
    const subs = await ctx.db
      .select({ game: games.name, confirmed: subscriptions.confirmedAt })
      .from(subscriptions)
      .leftJoin(games, eq(games.id, subscriptions.gameId))
      .where(eq(subscriptions.playerId, p.id));
    return {
      data: {
        found: true,
        reasonLogged: true,
        player: {
          username: p.username,
          displayName: p.displayName,
          email: maskEmail(p.email),
          createdAt: p.createdAt.toISOString(),
          linkedGames: linked.map((l) => ({ game: l.game, since: l.since.toISOString() })),
          cloudSaves: saves.map((s) => ({ game: s.game, slots: s.slots, lastUpdate: s.lastUpdate ? new Date(s.lastUpdate).toISOString() : null })),
          achievementsUnlocked: ach?.n ?? 0,
          subscriptions: subs.map((s) => ({ game: s.game ?? "newsletter", confirmed: Boolean(s.confirmed) })),
        },
        note: "Données d'un joueur : ne les recopie que si la demande de support l'exige, jamais en masse.",
      },
      sources: [{ kind: "journal", title: "Consultation inscrite au journal des consultations", url: "/admin/journal" }],
    };
  },
});
