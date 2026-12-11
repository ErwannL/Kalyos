import "server-only";
import type { Lang } from "@/i18n/config";
import { ModelError } from "../errors";
import type { AgentDefinition, ModelDriver, Principal, ScriptedBrain } from "../types";
import { AnthropicDriver, resolveAgentApiKey } from "./anthropic";
import { createScriptedDriver } from "./scripted";

type Env = Record<string, string | undefined>;

/** `AGENT_MODEL_DRIVER=fake` n'est honoré que hors production ou avec `E2E_TEST_ROUTES=1` (le serveur e2e tourne en production). */
export function fakeDriverAllowed(env: Env = process.env): boolean {
  return env.AGENT_MODEL_DRIVER === "fake" && (env.NODE_ENV !== "production" || env.E2E_TEST_ROUTES === "1");
}

/** Vrai si une clé d'API existe ou si le pilote factice est autorisé : un modèle est disponible pour les agents en général. */
export function agentsEnabled(env: Env = process.env): boolean {
  return fakeDriverAllowed(env) || !!resolveAgentApiKey(env);
}

/**
 * Vrai si CET agent peut répondre : pilote factice autorisé, ou clé d'API présente ET, quand l'agent déclare `enableEnv`, cette
 * variable vaut « 1 ». C'est la seule condition lue par `getModelDriver` et par le rendu du widget : une clé posée pour un autre
 * usage ne met jamais en ligne un agent qui exige une mise en ligne explicite.
 */
export function agentEnabled(agent: Pick<AgentDefinition, "enableEnv">, env: Env = process.env): boolean {
  if (fakeDriverAllowed(env)) return true;
  if (!resolveAgentApiKey(env)) return false;
  return !agent.enableEnv || env[agent.enableEnv]?.trim() === "1";
}

/** Cerveau par défaut du modèle factice quand l'agent n'en déclare pas. */
export const defaultBrain: ScriptedBrain = ({ lang }) => ({
  say:
    lang === "en"
      ? "I am a fake model used for tests: I cannot answer real questions."
      : "Je suis un modèle factice utilisé pour les tests : je ne peux pas répondre à de vraies questions.",
});

/** Pilote de modèle de l'agent : factice si autorisé, sinon Anthropic si l'agent est en ligne (`agentEnabled`), sinon erreur `not_configured`. */
export function getModelDriver(
  agent: Pick<AgentDefinition, "scripted" | "enableEnv">,
  ctx: { lang: Lang; principal: Principal },
  env: Env = process.env,
): ModelDriver {
  if (fakeDriverAllowed(env)) return createScriptedDriver(agent.scripted ?? defaultBrain, ctx);
  const apiKey = resolveAgentApiKey(env);
  if (!apiKey || !agentEnabled(agent, env)) throw new ModelError("not_configured");
  return new AnthropicDriver({ apiKey });
}
