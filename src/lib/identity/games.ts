/**
 * Compte unique : prévenir les jeux du studio qu'un compte Kalyos est supprimé, AVANT de le supprimer.
 * Seul Ascendrya a une API interne pour l'instant : `POST {ASCENDRYA_INTERNAL_URL}/api/internal/kalyos/player-deleted`,
 * `Authorization: Bearer <IDENTITY_API_SECRET>` (même valeur que KALYOS_IDENTITY_SECRET côté Ascendrya), corps `{ playerId }`.
 */

export interface GameNotifierDeps {
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Vrai si le jeu a confirmé la suppression (200). Faux sinon (non configuré, injoignable, délai dépassé, réponse non 200) :
 * l'appelant ne supprime alors rien. Un jeu lié sans API de suppression connue est refusé aussi (on ne laisse pas de
 * données de jeu orphelines sans le dire).
 */
export async function notifyGameOfDeletion(gameSlug: string, playerId: string, deps: GameNotifierDeps = {}): Promise<boolean> {
  const env = deps.env ?? process.env;
  if (gameSlug !== "ascendrya") {
    console.error(`[compte-unique] suppression : aucun moyen de prévenir le jeu « ${gameSlug} ».`);
    return false;
  }
  const base = env.ASCENDRYA_INTERNAL_URL?.trim().replace(/\/+$/, "");
  const secret = env.IDENTITY_API_SECRET;
  if (!base || !secret) {
    console.error("[compte-unique] suppression : ASCENDRYA_INTERNAL_URL ou IDENTITY_API_SECRET manquant.");
    return false;
  }
  try {
    const res = await (deps.fetchImpl ?? fetch)(`${base}/api/internal/kalyos/player-deleted`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ playerId }),
      signal: AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status !== 200) {
      console.error(`[compte-unique] suppression : Ascendrya a répondu ${res.status}.`);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[compte-unique] suppression : Ascendrya injoignable", e instanceof Error ? e.name : "inconnue");
    return false;
  }
}
