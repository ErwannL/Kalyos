import { createHash, randomUUID } from "node:crypto";
import { and, eq, isNull, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, subscriptions } from "@/db/schema";
import { purgeOldAudit } from "@/lib/audit";
import { purgeStaleRateLimits } from "@/lib/auth/rate-limit";
import { hitRateLimit } from "@/lib/platform/rate-limit";
import type { Lang } from "@/i18n/config";
import { CONFIRM_TTL_MS, consentVersion } from "./consent";
import { confirmationEmail, siteUrl } from "./emails";
import type { Mailer } from "./mailer";
import { hashToken, newToken } from "./tokens";
import { subscribeSchema } from "./validation";

export const IP_LIMIT = { max: 10, windowMs: 60 * 60 * 1000 };
/** Repli sans IP de confiance : toutes les demandes partagent ce plafond. */
export const GLOBAL_LIMIT = { max: 200, windowMs: 60 * 60 * 1000 };
export const EMAIL_LIMIT = { max: 3, windowMs: 60 * 60 * 1000 };

export type SubscribeResult =
  | { status: "ok" }
  | { status: "invalid"; message: string }
  | { status: "rate_limited"; retryAfter: number };

export interface SubscribeContext {
  /** IP issue de TRUST_PROXY_HEADER, ou null (pas de limite par IP). Jamais stockée : clé de rate limit seulement. */
  ip: string | null;
  mailer: Mailer | null;
  baseUrl?: string;
  /** Abonnement depuis un compte joueur : la ligne lui est rattachée. Une ligne qui n'est pas à lui n'est jamais modifiée. */
  playerId?: string;
  /** Langue du texte de consentement affiché et des e-mails (défaut : français). Enregistrée avec l'abonnement. */
  lang?: Lang;
  now?: Date;
}

/**
 * Inscription (double opt-in). La réponse est la même que l'adresse soit nouvelle, en attente ou déjà confirmée :
 * pas d'énumération. Le champ piège (`website`) rempli par un robot donne un faux succès sans rien enregistrer.
 */
export async function subscribe(
  db: Db,
  input: { email?: unknown; consent?: unknown; game?: unknown; website?: unknown },
  ctx: SubscribeContext,
): Promise<SubscribeResult> {
  const now = ctx.now ?? new Date();
  // Purge opportuniste (une seule requête DELETE indexée par date) : complète le cron quotidien.
  await purgeExpiredSubscriptions(db, now).catch(() => undefined);
  if (typeof input.website === "string" && input.website.trim() !== "") return { status: "ok" };

  // Sans IP de confiance (TRUST_PROXY_HEADER absent), une limite globale borne quand même l'envoi massif d'e-mails.
  const ipWait = ctx.ip
    ? await hitRateLimit(db, `sub-ip:${ctx.ip}`, IP_LIMIT.max, IP_LIMIT.windowMs, now)
    : await hitRateLimit(db, "sub-global", GLOBAL_LIMIT.max, GLOBAL_LIMIT.windowMs, now);
  if (ipWait > 0) return { status: "rate_limited", retryAfter: ipWait };
  const parsed = subscribeSchema.safeParse({ email: input.email, consent: input.consent, game: input.game });
  if (!parsed.success) return { status: "invalid", message: parsed.error.issues[0]?.message ?? "Formulaire invalide." };
  const { email, game: slug } = parsed.data;

  // La clé de rate limit ne contient qu'un hash : pas d'adresse en clair dans login_attempts.
  const emailWait = await hitRateLimit(
    db,
    `sub-email:${createHash("sha256").update(email).digest("hex")}`,
    EMAIL_LIMIT.max,
    EMAIL_LIMIT.windowMs,
    now,
  );
  if (emailWait > 0) return { status: "rate_limited", retryAfter: emailWait };

  let gameId: string | null = null;
  let gameName: string | undefined;
  if (slug) {
    const [g] = await db
      .select({ id: games.id, name: games.name })
      .from(games)
      .where(and(eq(games.slug, slug), eq(games.status, "en-projet"), eq(games.published, true)))
      .limit(1);
    if (!g) return { status: "invalid", message: "Ce jeu n'est pas ouvert aux préinscriptions." };
    gameId = g.id;
    gameName = g.name;
  }

  const [existing] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.email, email), sql`coalesce(${subscriptions.gameId}, '') = ${gameId ?? ""}`))
    .limit(1);
  if (existing?.confirmedAt) return { status: "ok" }; // déjà confirmée : aucun signe visible
  // Depuis un compte : une ligne anonyme (ou d'un autre compte) n'est ni reprise ni modifiée ; réponse neutre.
  if (ctx.playerId && existing && existing.playerId !== ctx.playerId) return { status: "ok" };

  const confirmToken = newToken();
  const unsubscribeToken = newToken();
  const tokens = {
    confirmTokenHash: hashToken(confirmToken),
    unsubscribeTokenHash: hashToken(unsubscribeToken),
    consentTextVersion: consentVersion(ctx.lang),
    consentAt: now,
    createdAt: now,
    // Langue de l'inscription : celle des e-mails (un nouvel envoi dans l'autre langue met la ligne à jour).
    locale: ctx.lang ?? "fr",
  };
  try {
    if (existing) {
      await db.update(subscriptions).set(tokens).where(eq(subscriptions.id, existing.id));
    } else {
      await db.insert(subscriptions).values({ id: randomUUID(), email, playerId: ctx.playerId ?? null, gameId, source: gameId ? "jeu" : "accueil", ...tokens });
    }
  } catch (e) {
    // Course entre deux envois simultanés (unicité) : l'autre requête s'en charge.
    console.warn("[abonnement] écriture refusée", e instanceof Error ? e.name : "inconnue");
    return { status: "ok" };
  }

  if (!ctx.mailer) {
    console.warn("[abonnement] aucun mailer configuré : inscription enregistrée, e-mail de confirmation non envoyé.");
  } else {
    try {
      await ctx.mailer.send({
        to: email,
        ...confirmationEmail({ base: ctx.baseUrl ?? siteUrl(), confirmToken, unsubscribeToken, gameName, lang: ctx.lang }),
      });
    } catch (e) {
      console.error("[abonnement] envoi de l'e-mail de confirmation en échec", e instanceof Error ? e.name : "inconnue");
    }
  }
  return { status: "ok" };
}

export type ConfirmResult = "confirmed" | "already" | "expired" | "invalid";

export async function confirmSubscription(db: Db, token: string, now = new Date()): Promise<ConfirmResult> {
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.confirmTokenHash, hashToken(token))).limit(1);
  if (!row) return "invalid";
  if (row.confirmedAt) return "already";
  if (row.createdAt.getTime() + CONFIRM_TTL_MS <= now.getTime()) {
    await db.delete(subscriptions).where(eq(subscriptions.id, row.id));
    return "expired";
  }
  await db.update(subscriptions).set({ confirmedAt: now }).where(eq(subscriptions.id, row.id));
  return "confirmed";
}

/** Désinscription : la ligne est supprimée (pas un simple drapeau). Retourne false si le jeton ne correspond à rien. */
export async function unsubscribe(db: Db, token: string): Promise<boolean> {
  const res = await db
    .delete(subscriptions)
    .where(eq(subscriptions.unsubscribeTokenHash, hashToken(token)))
    .returning({ id: subscriptions.id });
  return res.length > 0;
}

/**
 * Supprime les inscriptions non confirmées dont le lien a expiré (7 jours). Purge aussi le journal des
 * consultations (`audit_log`) au-delà d'un an ; la valeur retournée ne compte que les inscriptions.
 */
export async function purgeExpiredSubscriptions(db: Db, now = new Date()): Promise<number> {
  await purgeOldAudit(db, now);
  await purgeStaleRateLimits(db, now);
  const res = await db
    .delete(subscriptions)
    .where(and(isNull(subscriptions.confirmedAt), lte(subscriptions.createdAt, new Date(now.getTime() - CONFIRM_TTL_MS))))
    .returning({ id: subscriptions.id });
  return res.length;
}
