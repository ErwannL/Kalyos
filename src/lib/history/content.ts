import type { Db } from "@/db/client";
import type { HistoryVia } from "@/db/schema";
import { getGameById, saveGame } from "@/lib/content/games";
import type { GameInput } from "@/lib/content/validation";
import type { ReleaseValues } from "@/lib/github/schemas";
import { deleteReleaseByGithubId, upsertRelease } from "@/lib/github/store";
import { recordChange, type HistoryActor } from "./index";
import { findReleaseId } from "./snapshots";
import { historized } from "./track";

/**
 * Écritures qui demandent plus qu'un simple `historized` : plusieurs entrées liées, ou une ressource repérée par un
 * identifiant externe (release GitHub).
 */

/** Jeu créé ou modifié ; si le repo GitHub lié ou son lien public change, une entrée « github_link » est écrite en plus de celle du jeu. */
export async function saveGameWithHistory(db: Db, actor: HistoryActor, input: GameInput, via?: HistoryVia) {
  return historized(db, { actor, via, type: "game", id: input.id ?? ((r: Awaited<ReturnType<typeof saveGame>>) => r.game.id) }, async (tx) => {
    const prev = input.id ? await getGameById(tx, input.id) : null;
    const prevRepo = prev?.githubRepo ?? null;
    const prevPublic = prev?.githubLinkPublic ?? false;
    const r = await saveGame(tx, input);
    const nextRepo = r.game.githubRepo ?? null;
    const nextPublic = r.game.githubLinkPublic ?? false;
    if (prevRepo !== nextRepo || prevPublic !== nextPublic) {
      await recordChange(tx, {
        actor,
        via,
        action: !prevRepo ? "create" : !nextRepo ? "delete" : "update",
        resource: { type: "github_link", id: r.game.id, label: r.game.name },
        before: prevRepo ? { githubRepo: prevRepo, githubLinkPublic: prevPublic } : null,
        after: nextRepo ? { githubRepo: nextRepo, githubLinkPublic: nextPublic } : null,
      });
    }
    return r;
  });
}

/** Release insérée ou mise à jour (webhook GitHub ou import depuis l'admin). Aucune entrée si rien n'a changé. */
export async function upsertReleaseWithHistory(db: Db, ctx: { actor: HistoryActor; via: HistoryVia }, gameId: string, values: ReleaseValues) {
  const existing = await findReleaseId(db, gameId, values.githubReleaseId);
  return historized(db, { ...ctx, type: "release", id: existing ?? ((id: string | null) => id) }, async (tx) => {
    await upsertRelease(tx, gameId, values);
    return findReleaseId(tx, gameId, values.githubReleaseId);
  });
}

/** Release supprimée côté GitHub. Retourne le nombre de lignes supprimées. */
export async function deleteReleaseWithHistory(db: Db, ctx: { actor: HistoryActor; via: HistoryVia }, gameId: string, githubReleaseId: number) {
  const existing = await findReleaseId(db, gameId, githubReleaseId);
  if (!existing) return 0;
  return historized(db, { ...ctx, type: "release", id: existing }, (tx) => deleteReleaseByGithubId(tx, gameId, githubReleaseId));
}
