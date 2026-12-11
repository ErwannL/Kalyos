import type { GameStatus } from "@/db/schema";

export const STATUT_LABELS: Record<GameStatus, string> = {
  "en-cours": "En cours",
  "en-projet": "En projet",
  sorti: "Sorti",
};
