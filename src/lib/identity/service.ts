import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { games, playerLinks, players, subscriptions, type Player } from "@/db/schema";
import { hashPassword, isScryptHash } from "@/lib/auth/password";
import { checkPlayerCredentials, isUsernameTaken, usernameIs } from "@/lib/players/accounts";
import { RESERVED_USERNAME_RE, USERNAME_RE, usernameSchema } from "@/lib/players/validation";
import { hashToken, newToken } from "@/lib/subscriptions/tokens";
import type { IdentityResult } from "./http";

/**
 * Compte unique Kalyos ↔ jeux du studio : logique des routes `/api/internal/identity/*` (contrat du 11 décembre 2026).
 * Jamais de mot de passe ni de hash dans les réponses ou les journaux.
 */

export const IMPORT_SOURCE = "ascendrya-import";
export const gameConsentVersion = (game: string) => `jeu:${game}`;

const game = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "Jeu invalide.");
const externalId = z.union([z.string().trim().min(1).max(128), z.number().int().nonnegative()]).transform(String);
const playerId = z.string().trim().min(1).max(100);

const invalid = (error: z.ZodError): IdentityResult => ({
  status: 400,
  body: { error: "invalid", message: error.issues[0]?.message ?? "Requête invalide." },
});
const notFound: IdentityResult = { status: 404, body: { error: "not_found" } };
const usernameTaken: IdentityResult = { status: 409, body: { error: "username_taken" } };
const alreadyLinked: IdentityResult = { status: 409, body: { error: "already_linked" } };

const isUniqueViolation = (e: unknown) => {
  const text = e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ""}` : "";
  return /UNIQUE constraint failed/i.test(text);
};

async function findLink(db: Db, gameSlug: string, extId: string) {
  const [row] = await db
    .select()
    .from(playerLinks)
    .where(and(eq(playerLinks.gameSlug, gameSlug), eq(playerLinks.externalId, extId)))
    .limit(1);
  return row;
}

async function findActivePlayer(db: Db, id: string): Promise<Player | undefined> {
  const [row] = await db.select().from(players).where(eq(players.id, id)).limit(1);
  return row && !row.deletedAt ? row : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------

const verifySchema = z.object({
  login: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(256),
  game,
});

/** `verify` : identifiant (pseudo sans casse OU e-mail) + mot de passe. Rate limit par identifiant (`login_attempts`). */
export async function identityVerify(db: Db, body: unknown, now = new Date()): Promise<IdentityResult> {
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) return invalid(parsed.error);
  // Appel local du serveur du jeu : pas de clé par IP (toutes les requêtes viennent de 127.0.0.1).
  const r = await checkPlayerCredentials(db, parsed.data.login, parsed.data.password, null, now);
  if (r.status === 429) {
    return { status: 429, body: { error: "rate_limited", retryAfter: r.retryAfter }, headers: { "Retry-After": String(r.retryAfter) } };
  }
  if (r.status !== 200) return { status: 401, body: { error: "invalid_credentials" } };
  const p = r.player;
  return {
    status: 200,
    body: { playerId: p.id, username: p.username, email: p.email, emailVerified: p.emailVerifiedAt !== null },
  };
}

// ---------------------------------------------------------------------------------------------------------------------

/** Mot de passe saisi dans un jeu : la règle du jeu s'applique (Ascendrya : 8 à 200 caractères). */
const registerSchema = z.object({
  username: usernameSchema,
  password: z.string().min(8, "Mot de passe trop court.").max(200, "Mot de passe trop long."),
  game,
  externalId,
});

/** `register` : joueur sans e-mail, consentement donné dans le jeu, lien (jeu, identifiant du jeu) créé avec lui. */
export async function identityRegister(db: Db, body: unknown, now = new Date()): Promise<IdentityResult> {
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) return invalid(parsed.error);
  const d = parsed.data;
  if (await findLink(db, d.game, d.externalId)) return alreadyLinked;
  if (await isUsernameTaken(db, d.username)) return usernameTaken;

  const player: Player = {
    id: randomUUID(),
    email: null,
    username: d.username,
    emailVerifiedAt: null,
    displayName: d.username,
    passwordHash: await hashPassword(d.password),
    consentVersion: gameConsentVersion(d.game),
    consentAt: now,
    createdAt: now,
    deletedAt: null,
  };
  try {
    await db.transaction(async (tx) => {
      await tx.insert(players).values(player);
      await tx.insert(playerLinks).values({ playerId: player.id, gameSlug: d.game, externalId: d.externalId, createdAt: now });
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    // Course : l'une des deux contraintes a été prise entre-temps. Rien n'a été écrit (transaction).
    return (await isUsernameTaken(db, d.username)) ? usernameTaken : alreadyLinked;
  }
  return { status: 201, body: { playerId: player.id, username: player.username } };
}

// ---------------------------------------------------------------------------------------------------------------------

const linkSchema = z.object({ playerId, game, externalId });

/** `link` : idempotent. 409 si (jeu, identifiant) est lié à un autre joueur, ou si ce joueur a déjà un autre compte dans ce jeu. */
export async function identityLink(db: Db, body: unknown, now = new Date()): Promise<IdentityResult> {
  const parsed = linkSchema.safeParse(body);
  if (!parsed.success) return invalid(parsed.error);
  const d = parsed.data;
  if (!(await findActivePlayer(db, d.playerId))) return notFound;
  const existing = await findLink(db, d.game, d.externalId);
  if (existing) return existing.playerId === d.playerId ? { status: 204 } : alreadyLinked;
  try {
    await db.insert(playerLinks).values({ playerId: d.playerId, gameSlug: d.game, externalId: d.externalId, createdAt: now });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    // Ce joueur a déjà un autre identifiant dans ce jeu (ou course) : rien n'est écrasé.
    const again = await findLink(db, d.game, d.externalId);
    return again?.playerId === d.playerId ? { status: 204 } : alreadyLinked;
  }
  return { status: 204 };
}

const unlinkSchema = z.object({ playerId, game });

/** `unlink` : idempotent (204 même s'il n'y avait pas de lien). */
export async function identityUnlink(db: Db, body: unknown): Promise<IdentityResult> {
  const parsed = unlinkSchema.safeParse(body);
  if (!parsed.success) return invalid(parsed.error);
  await db
    .delete(playerLinks)
    .where(and(eq(playerLinks.playerId, parsed.data.playerId), eq(playerLinks.gameSlug, parsed.data.game)));
  return { status: 204 };
}

// ---------------------------------------------------------------------------------------------------------------------

const renameSchema = z.object({ playerId, username: usernameSchema });

/**
 * `rename` : nouveau pseudo (unicité sans casse ; changer seulement la casse de son propre pseudo est permis).
 * Le nom affiché suit le pseudo s'il en était une copie ; un nom affiché choisi à part n'est pas écrasé.
 */
export async function identityRename(db: Db, body: unknown): Promise<IdentityResult> {
  const parsed = renameSchema.safeParse(body);
  if (!parsed.success) return invalid(parsed.error);
  const { playerId: id, username } = parsed.data;
  const player = await findActivePlayer(db, id);
  if (!player) return notFound;
  if (await isUsernameTaken(db, username, id)) return usernameTaken;
  const displayName = player.username !== null && player.displayName === player.username ? username : player.displayName;
  try {
    await db.update(players).set({ username, displayName }).where(eq(players.id, id));
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    return usernameTaken;
  }
  return { status: 200, body: { username } };
}

// ---------------------------------------------------------------------------------------------------------------------

/** Date reçue d'un jeu : millisecondes (ou secondes si < 1e11) depuis l'époque, ou texte ISO. null si absente ou illisible. */
export function parseGameDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  let d: Date;
  if (typeof v === "number") d = new Date(v < 1e11 ? v * 1000 : v);
  else if (typeof v === "string") d = /^\d+$/.test(v) ? new Date(Number(v) < 1e11 ? Number(v) * 1000 : Number(v)) : new Date(v);
  else return null;
  return Number.isNaN(d.getTime()) ? null : d;
}

const dateLike = z.union([z.number(), z.string().max(64), z.null()]).optional();

const importSchema = z.object({
  game,
  accounts: z
    .array(
      z.object({
        externalId,
        username: z.string().max(100),
        passwordHash: z.string().max(512),
        createdAt: dateLike,
        lastSeenAt: dateLike,
      }),
    )
    .max(20_000)
    .default([]),
  preregistrations: z
    .array(
      z.object({
        email: z.string().max(320),
        consentVersion: z.string().max(100).nullish(),
        consentAt: dateLike,
        confirmedAt: dateLike,
        lang: z.string().max(10).nullish(),
      }),
    )
    .max(100_000)
    .default([]),
});

type ImportStatus = { externalId: string; playerId: string | null; status: "created" | "linked" | "skipped"; reason?: string };

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const SCRYPT_HASH_RE = /^scrypt\$\d{1,8}\$[A-Za-z0-9+/]+={0,2}\$[A-Za-z0-9+/]+={0,2}$/;
const isImportableHash = (h: string) => (isScryptHash(h) ? SCRYPT_HASH_RE.test(h) : h.startsWith("$argon2id$"));

/**
 * `import` : reprise des comptes et préinscriptions d'un jeu. Idempotent ; ne modifie jamais une ligne existante.
 * - compte déjà lié → « linked » ; pseudo déjà pris → « skipped » (username_conflict) ; sinon création avec le hash tel quel.
 * - préinscription → `subscriptions` (source `ascendrya-import`, `confirmed_at` recopié tel quel), rattachée au joueur qui a
 *   cette adresse s'il existe. Les jetons sont aléatoires et jetés : la personne se désinscrit par son compte ou via le studio.
 */
export async function identityImport(db: Db, body: unknown, now = new Date()): Promise<IdentityResult> {
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) return invalid(parsed.error);
  const { game: gameSlug, accounts, preregistrations } = parsed.data;

  let gameId: string | null = null;
  if (preregistrations.length > 0) {
    const [g] = await db.select({ id: games.id }).from(games).where(eq(games.slug, gameSlug)).limit(1);
    // Vérifié avant toute écriture : rien n'est importé à moitié.
    if (!g) return { status: 400, body: { error: "invalid", message: "Jeu inconnu de Kalyos." } };
    gameId = g.id;
  }

  const results: ImportStatus[] = [];
  for (const a of accounts) {
    const extId = a.externalId;
    const link = await findLink(db, gameSlug, extId);
    if (link) {
      results.push({ externalId: extId, playerId: link.playerId, status: "linked" });
      continue;
    }
    const username = a.username.trim();
    if (!USERNAME_RE.test(username) || RESERVED_USERNAME_RE.test(username)) {
      results.push({ externalId: extId, playerId: null, status: "skipped", reason: "invalid_username" });
      continue;
    }
    if (!isImportableHash(a.passwordHash)) {
      results.push({ externalId: extId, playerId: null, status: "skipped", reason: "invalid_hash" });
      continue;
    }
    const [owner] = await db.select({ id: players.id }).from(players).where(usernameIs(username)).limit(1);
    if (owner) {
      results.push({ externalId: extId, playerId: null, status: "skipped", reason: "username_conflict" });
      continue;
    }
    const createdAt = parseGameDate(a.createdAt) ?? now;
    const id = randomUUID();
    try {
      await db.transaction(async (tx) => {
        await tx.insert(players).values({
          id,
          email: null,
          username,
          emailVerifiedAt: null,
          displayName: username,
          passwordHash: a.passwordHash,
          consentVersion: gameConsentVersion(gameSlug),
          consentAt: createdAt,
          createdAt,
          deletedAt: null,
        });
        await tx.insert(playerLinks).values({ playerId: id, gameSlug, externalId: extId, createdAt: now });
      });
      results.push({ externalId: extId, playerId: id, status: "created" });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      results.push({ externalId: extId, playerId: null, status: "skipped", reason: "username_conflict" });
    }
  }

  const prereg = { created: 0, alreadyPresent: 0, linkedToPlayer: 0, invalid: 0 };
  for (const p of preregistrations) {
    const email = emailSchema.safeParse(p.email);
    const consentAt = parseGameDate(p.consentAt);
    // Consentement non daté : rien n'est inventé, la ligne n'est pas importée.
    if (!email.success || !consentAt || !gameId) {
      prereg.invalid++;
      continue;
    }
    const [existing] = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(and(eq(subscriptions.email, email.data), sql`coalesce(${subscriptions.gameId}, '') = ${gameId}`))
      .limit(1);
    if (existing) {
      prereg.alreadyPresent++;
      continue;
    }
    const [owner] = await db.select({ id: players.id }).from(players).where(eq(players.email, email.data)).limit(1);
    try {
      await db.insert(subscriptions).values({
        id: randomUUID(),
        email: email.data,
        gameId,
        playerId: owner?.id ?? null,
        consentTextVersion: p.consentVersion?.trim() || `${gameSlug}:inconnue`,
        consentAt,
        confirmTokenHash: hashToken(newToken()),
        confirmedAt: parseGameDate(p.confirmedAt),
        unsubscribeTokenHash: hashToken(newToken()),
        source: IMPORT_SOURCE,
        locale: p.lang?.toLowerCase().startsWith("en") ? "en" : "fr",
        createdAt: now,
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      prereg.alreadyPresent++;
      continue;
    }
    prereg.created++;
    if (owner) prereg.linkedToPlayer++;
  }

  return {
    status: 200,
    body: {
      accounts: results.map((r) => (r.reason ? r : { externalId: r.externalId, playerId: r.playerId, status: r.status })),
      preregistrations: prereg,
    },
  };
}
