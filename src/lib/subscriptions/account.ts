import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, subscriptions } from "@/db/schema";
import { subscribe, type SubscribeContext, type SubscribeResult } from "./service";

/**
 * Newsletter dans le compte joueur (carte 254, lot 3).
 *
 * Rattachement : par l'adresse e-mail du compte, sans nouvelle donnée ni colonne `player_id` (l'e-mail normalisé
 * est déjà la clé de `subscriptions`). Un joueur ne lit et ne modifie que les lignes dont l'e-mail est le sien.
 *
 * Choix : le double opt-in n'est PAS sauté. L'adresse d'un compte joueur n'est pas vérifiée à l'inscription
 * (aucun e-mail de vérification) : sauter la confirmation permettrait d'abonner un tiers en créant un compte avec son adresse.
 * L'abonnement depuis le compte réutilise donc `subscribe` (consentement explicite horodaté, e-mail de confirmation).
 */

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

export async function listPlayerSubscriptions(db: Db, email: string): Promise<PlayerSubscription[]> {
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
    .where(eq(subscriptions.email, email))
    .orderBy(asc(subscriptions.createdAt), asc(subscriptions.id));
  return rows.map((r) => ({
    id: r.id,
    gameId: r.gameId,
    label: r.gameId ? (r.gameName ?? "Jeu supprimé") : "Newsletter du studio",
    confirmedAt: r.confirmedAt,
    consentAt: r.consentAt,
  }));
}

/** Listes auxquelles le joueur n'est pas (encore) inscrit : newsletter + jeux publiés au statut « en-projet ». */
export async function listAvailableLists(db: Db, email: string): Promise<AvailableList[]> {
  const mine = await listPlayerSubscriptions(db, email);
  const out: AvailableList[] = [];
  if (!mine.some((s) => s.gameId === null)) out.push({ label: "Newsletter du studio" });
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
  player: { email: string },
  input: { game?: unknown; consent?: unknown },
  ctx: SubscribeContext,
): Promise<SubscribeResult> {
  return subscribe(db, { email: player.email, consent: input.consent, game: input.game }, ctx);
}

/** Désinscription (suppression de la ligne) limitée aux lignes de l'e-mail du joueur. Faux si l'id n'est pas à lui. */
export async function unsubscribeFromAccount(db: Db, player: { email: string }, subscriptionId: string): Promise<boolean> {
  const res = await db
    .delete(subscriptions)
    .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.email, player.email)))
    .returning({ id: subscriptions.id });
  return res.length > 0;
}
