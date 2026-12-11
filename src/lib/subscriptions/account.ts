import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, subscriptions } from "@/db/schema";
import { subscribe, type SubscribeContext, type SubscribeResult } from "./service";

/**
 * Newsletter dans le compte joueur (carte 254, lot 3).
 *
 * Rattachement : la page ne lit et ne modifie que les lignes portant `subscriptions.player_id` du joueur. Depuis le compte
 * unique (11 décembre 2026), l'inscription web rattache aussi les lignes anonymes de la même adresse (`registerPlayer`),
 * et l'import d'un jeu rattache une préinscription au joueur qui a cette adresse. Attention : l'adresse d'un compte n'est
 * pas vérifiée (`email_verified_at` toujours NULL), choix du contrat du compte unique, à revoir avec une vérification d'e-mail.
 *
 * Le double opt-in n'est PAS sauté, pour la même raison : `subscribe` envoie la confirmation, avec consentement explicite horodaté.
 * Si l'adresse est déjà abonnée anonymement à la liste, rien n'est modifié et la réponse reste neutre (pas de fuite).
 */

/** Libellés français stockés par la couche métier ; la page les remplace par la traduction. */
export const STUDIO_LIST_LABEL = "Newsletter du studio";
export const DELETED_GAME_LABEL = "Jeu supprimé";

export interface PlayerSubscription {
  id: string;
  /** null = newsletter du studio. */
  gameId: string | null;
  label: string;
  confirmedAt: Date | null;
  consentAt: Date;
}

export interface AvailableList {
  /** Slug du jeu, ou undefined pour la newsletter du studio. */
  game?: string;
  label: string;
}

export async function listPlayerSubscriptions(db: Db, playerId: string): Promise<PlayerSubscription[]> {
  const rows = await db
    .select({
      id: subscriptions.id,
      gameId: subscriptions.gameId,
      gameName: games.name,
      confirmedAt: subscriptions.confirmedAt,
      consentAt: subscriptions.consentAt,
    })
    .from(subscriptions)
    .leftJoin(games, eq(games.id, subscriptions.gameId))
    .where(eq(subscriptions.playerId, playerId))
    .orderBy(asc(subscriptions.createdAt), asc(subscriptions.id));
  return rows.map((r) => ({
    id: r.id,
    gameId: r.gameId,
    label: r.gameId ? (r.gameName ?? DELETED_GAME_LABEL) : STUDIO_LIST_LABEL,
    confirmedAt: r.confirmedAt,
    consentAt: r.consentAt,
  }));
}

/** Listes auxquelles le joueur n'est pas (encore) inscrit : newsletter + jeux publiés au statut « en-projet ». */
export async function listAvailableLists(db: Db, playerId: string): Promise<AvailableList[]> {
  const mine = await listPlayerSubscriptions(db, playerId);
  const out: AvailableList[] = [];
  if (!mine.some((s) => s.gameId === null)) out.push({ label: STUDIO_LIST_LABEL });
  const open = await db
    .select({ id: games.id, slug: games.slug, name: games.name })
    .from(games)
    .where(and(eq(games.status, "en-projet"), eq(games.published, true)))
    .orderBy(asc(games.name));
  for (const g of open) if (!mine.some((s) => s.gameId === g.id)) out.push({ game: g.slug, label: g.name });
  return out;
}

/** Abonnement depuis le compte : e-mail du compte uniquement (jamais saisi), consentement explicite, double opt-in conservé. */
export async function subscribeFromAccount(
  db: Db,
  player: { id: string; email: string | null },
  input: { game?: unknown; consent?: unknown },
  ctx: SubscribeContext,
): Promise<SubscribeResult> {
  // Compte créé depuis un jeu, sans adresse : rien à abonner.
  if (!player.email) return { status: "invalid", message: "Adresse e-mail invalide." };
  return subscribe(db, { email: player.email, consent: input.consent, game: input.game }, { ...ctx, playerId: player.id });
}

/** Désinscription (suppression de la ligne) limitée aux lignes de l'e-mail du joueur. Faux si l'id n'est pas à lui. */
export async function unsubscribeFromAccount(db: Db, player: { id: string }, subscriptionId: string): Promise<boolean> {
  const res = await db
    .delete(subscriptions)
    .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.playerId, player.id)))
    .returning({ id: subscriptions.id });
  return res.length > 0;
}
