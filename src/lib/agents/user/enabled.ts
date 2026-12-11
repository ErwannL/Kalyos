import "server-only";
import { agentEnabled } from "../core/drivers";
import { USER_AGENT_ENABLE_ENV } from "./enable-env";

/**
 * Vrai si l'assistant du site doit être rendu et peut répondre (voir `USER_AGENT_ENABLE_ENV`). Module léger, fait pour le layout
 * racine : il n'importe ni les outils ni la base de connaissances de l'agent.
 */
export function userAssistantEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return agentEnabled({ enableEnv: USER_AGENT_ENABLE_ENV }, env);
}
