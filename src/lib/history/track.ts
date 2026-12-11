import type { Db } from "@/db/client";
import type { HistoryAction, HistoryResource, HistoryVia } from "@/db/schema";
import { recordChange, type HistoryActor } from "./index";
import { loadResource } from "./snapshots";

export interface TrackSpec<T> {
  actor: HistoryActor;
  via?: HistoryVia;
  type: HistoryResource;
  /** Identifiant connu avant l'écriture (mise à jour, suppression), ou déduit du résultat (création). */
  id: string | ((result: T) => string | null | undefined);
  /** Par défaut : create, update ou delete selon que la ressource existe avant et après. */
  action?: HistoryAction;
}

/**
 * Exécute une écriture de l'admin et son entrée d'historique dans UNE transaction : si l'entrée ne peut pas être écrite,
 * l'écriture est annulée (aucune modification sans trace). L'instantané avant est lu avant l'écriture, l'instantané
 * après juste derrière, avec le même chargeur en liste blanche (`snapshots.ts`).
 *
 * À ne pas utiliser autour d'un appel réseau long (traduction IA) : la transaction garderait le verrou d'écriture.
 */
export async function historized<T>(db: Db, spec: TrackSpec<T>, mutate: (tx: Db) => Promise<T>, now?: Date): Promise<T> {
  return db.transaction(async (rawTx) => {
    // La transaction drizzle offre la même API de requêtes que la base ; seuls `$client` et `batch` manquent, et les
    // fonctions d'écriture de l'admin ne s'en servent pas.
    const tx = rawTx as unknown as Db;
    const knownId = typeof spec.id === "string" ? spec.id : null;
    const before = knownId ? await loadResource(tx, spec.type, knownId) : null;
    const result = await mutate(tx);
    const id = knownId ?? (typeof spec.id === "function" ? spec.id(result) : null);
    if (!id) return result;
    const after = await loadResource(tx, spec.type, id);
    if (!before && !after) return result;
    const action = spec.action ?? (!before ? "create" : !after ? "delete" : "update");
    await recordChange(
      tx,
      {
        actor: spec.actor,
        via: spec.via,
        action,
        resource: { type: spec.type, id, label: (after ?? before)!.label },
        before: before?.snapshot ?? null,
        after: after?.snapshot ?? null,
      },
      now,
    );
    return result;
  });
}

/** Auteur d'une entrée à partir de l'utilisateur de la session. */
export const actorOf = (user: { id: string; name: string }): HistoryActor => ({ id: user.id, name: user.name });
