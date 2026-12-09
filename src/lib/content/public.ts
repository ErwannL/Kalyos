/**
 * Lecture publique du contenu (vitrine). Ne lève jamais : si la base est vide ou inaccessible
 * (build sans base, par exemple), on renvoie une valeur vide et la page est rendue à la demande
 * puis régénérée (ISR / revalidatePath).
 */
import { getDb } from "@/db/client";
import type { Page, Release } from "@/db/schema";
import { listPublicLeaderboards } from "@/lib/platform/leaderboards";
import { listReleases } from "@/lib/github/store";
import { getPublishedGame, listPublishedGames, type GameWithCover } from "./games";
import { getPressPublic, type PressPublic } from "./press";
import { getPublishedPage, listPublishedPageSlugs } from "./pages";


async function safe<T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.warn(`[content] ${label} : base inaccessible (${e instanceof Error ? e.message : String(e)}).`);
    return fallback;
  }
}

export const getGames = (): Promise<GameWithCover[]> => safe("jeux", [], () => listPublishedGames(getDb()));

export const getGame = (slug: string): Promise<GameWithCover | null> =>
  safe(`jeu ${slug}`, null, () => getPublishedGame(getDb(), slug));

export const getPage = (slug: string): Promise<Page | null> =>
  safe(`page ${slug}`, null, () => getPublishedPage(getDb(), slug));

export const getGameReleases = (gameId: string): Promise<Release[]> =>
  safe(`releases ${gameId}`, [], () => listReleases(getDb(), gameId, 10));

export const getGameLeaderboards = (gameId: string) =>
  safe(`classements ${gameId}`, [], () => listPublicLeaderboards(getDb(), gameId, 10));

export const getPress = (): Promise<PressPublic> =>
  safe("presse", { studioText: "", contact: "", games: [], kit: [] }, () => getPressPublic(getDb()));

export const getGameSlugs = async (): Promise<string[]> => (await getGames()).map((g) => g.slug);

export const getPageSlugs = (): Promise<string[]> => safe("pages", [], () => listPublishedPageSlugs(getDb()));

/** Premier paragraphe d'un texte Markdown (extrait pour l'accueil). */
export function firstParagraph(markdown: string): string {
  return markdown.trim().split(/\n\s*\n/)[0] ?? "";
}
