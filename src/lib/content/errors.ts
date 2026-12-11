export class SlugTakenError extends Error {
  constructor() {
    super("Ce slug est déjà utilisé.");
  }
}

export class NotFoundError extends Error {
  constructor(what = "Élément") {
    super(`${what} introuvable.`);
  }
}

export function isUniqueViolation(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.message} ${String((e as { cause?: unknown }).cause ?? "")}` : "";
  return /UNIQUE constraint/i.test(msg);
}

/** Lien GitHub public refusé : pas de repo, pas d'audit accepté, ou dernier audit refusé (motifs dans `reasons`). */
export class GithubLinkRefusedError extends Error {
  constructor(readonly reasons: { code: string; detail: string }[]) {
    super("Lien refusé : aucun audit accepté pour ce repo.");
  }
}
