import type { Principal } from "./types";

/** Clé stable et non personnelle d'un principal (quotas) : identifiant interne ou empreinte du cookie, jamais un nom. */
export function principalKey(p: Principal): string {
  switch (p.kind) {
    case "player":
      return `player:${p.playerId}`;
    case "staff":
      return `staff:${p.userId}`;
    case "visitor":
      return `visitor:${p.visitorId}`;
  }
}
