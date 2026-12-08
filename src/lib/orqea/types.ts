export interface BugInput {
  title: string;
  description: string;
  gameName: string;
  gameId: string | null;
  /** Pseudo Discord uniquement. */
  author: string;
  version?: string | null;
}

export interface BugCreated {
  /** Où le bug a été enregistré. */
  backend: "orqea" | "database";
  id: string;
  /** Lien vers la carte, si disponible. */
  url?: string;
}

/** Abstraction du suivi de bugs : Orqea, ou repli en base. */
export interface BugTracker {
  createBug(input: BugInput): Promise<BugCreated>;
}
