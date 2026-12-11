import type { AgentErrorCode } from "./protocol";

/**
 * Erreur du pilote de modèle. `code` est interne au socle (jamais le texte de l'API) ; `status` est le statut HTTP de
 * l'API Anthropic quand il y en a un. Le message ne contient jamais la clé ni le corps de la réponse.
 */
export class ModelError extends Error {
  constructor(
    readonly code: AgentErrorCode,
    readonly status?: number,
    message = `Erreur du modèle (${code}${status ? `, HTTP ${status}` : ""}).`,
  ) {
    super(message);
    this.name = "ModelError";
  }
}
