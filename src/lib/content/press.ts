import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, media, pressGames, pressKitMedia, pressSettings, type Game, type Media, type PressSettings } from "@/db/schema";
import { NotFoundError } from "./errors";
import type { PressInput } from "./validation";

export const PRESS_ID = "main";
export const TO_COMPLETE = "À compléter";

/** Aucun contact presse saisi : champ vide, ou « À compléter » posé par le seed. */
export const isContactToComplete = (contact: string) => {
  const c = contact.trim();
  return c === "" || c.localeCompare(TO_COMPLETE, "fr", { sensitivity: "base" }) === 0;
};

export interface PressAdminView {
  settings: PressSettings;
  kitMediaIds: string[];
  gameIds: string[];
}

export async function getPressSettings(db: Db): Promise<PressSettings> {
  const [row] = await db.select().from(pressSettings).where(eq(pressSettings.id, PRESS_ID)).limit(1);
  return row ?? { id: PRESS_ID, studioText: "", contact: "", updatedAt: new Date(0) };
}

export async function getPressAdmin(db: Db): Promise<PressAdminView> {
  const settings = await getPressSettings(db);
  const kit = await db.select({ id: pressKitMedia.mediaId }).from(pressKitMedia).orderBy(asc(pressKitMedia.sortOrder));
  const g = await db.select({ id: pressGames.gameId }).from(pressGames).orderBy(asc(pressGames.sortOrder));
  return { settings, kitMediaIds: kit.map((r) => r.id), gameIds: g.map((r) => r.id) };
}

/** Enregistre textes et sélections (remplacement complet). Refuse un média ou un jeu inexistant. */
export async function savePress(db: Db, input: PressInput, now = new Date()): Promise<void> {
  if (input.mediaIds.length) {
    const found = await db.select({ id: media.id }).from(media).where(inArray(media.id, input.mediaIds));
    if (found.length !== input.mediaIds.length) throw new NotFoundError("Média");
  }
  if (input.gameIds.length) {
    const found = await db.select({ id: games.id }).from(games).where(inArray(games.id, input.gameIds));
    if (found.length !== input.gameIds.length) throw new NotFoundError("Jeu");
  }
  const values = { studioText: input.studioText, contact: input.contact, updatedAt: now };
  await db.transaction(async (tx) => {
    await tx.insert(pressSettings).values({ id: PRESS_ID, ...values }).onConflictDoUpdate({ target: pressSettings.id, set: values });
    await tx.delete(pressKitMedia);
    await tx.delete(pressGames);
    if (input.mediaIds.length) await tx.insert(pressKitMedia).values(input.mediaIds.map((mediaId, sortOrder) => ({ mediaId, sortOrder })));
    if (input.gameIds.length) await tx.insert(pressGames).values(input.gameIds.map((gameId, sortOrder) => ({ gameId, sortOrder })));
  });
}

export interface PressPublic {
  studioText: string;
  contact: string;
  games: Game[];
  kit: Media[];
}

/** Données de la page publique : jeux publiés uniquement ; sans sélection, tous les jeux publiés. */
export async function getPressPublic(db: Db): Promise<PressPublic> {
  const settings = await getPressSettings(db);
  const kit = await db
    .select({ m: media })
    .from(pressKitMedia)
    .innerJoin(media, eq(media.id, pressKitMedia.mediaId))
    .orderBy(asc(pressKitMedia.sortOrder));
  const selected = await db
    .select({ g: games })
    .from(pressGames)
    .innerJoin(games, eq(games.id, pressGames.gameId))
    .orderBy(asc(pressGames.sortOrder));
  const published = selected.length
    ? selected.map((r) => r.g).filter((g) => g.published)
    : await db.select().from(games).where(eq(games.published, true)).orderBy(asc(games.sortOrder), asc(games.name));
  return { studioText: settings.studioText, contact: settings.contact, games: published, kit: kit.map((r) => r.m) };
}
