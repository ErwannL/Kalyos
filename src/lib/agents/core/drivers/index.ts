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

/** Vrai si une clé d'API existe ou si le pilote factice est autorisé. Sinon le widget n'est pas rendu. */
export function agentsEnabled(env: Env = process.env): boolean {
  return fakeDriverAllowed(env) || !!resolveAgentApiKey(env);
}

/** Cerveau par défaut du modèle factice quand l'agent n'en déclare pas. */
export const defaultBrain: ScriptedBrain = ({ lang }) => ({
  say:
    lang === "en"
      ? "I am a fake model used for tests: I cannot answer real questions."
      : "Je suis un modèle factice utilisé pour les tests : je ne peux pas répondre à de vraies questions.",
});

/** Pilote de modèle de l'agent : factice si autorisé, sinon Anthropic, sinon erreur `not_configured`. */
export function getModelDriver(
  agent: Pick<AgentDefinition, "scripted">,
  ctx: { lang: Lang; principal: Principal },
  env: Env = process.env,
): ModelDriver {
  if (fakeDriverAllowed(env)) return createScriptedDriver(agent.scripted ?? defaultBrain, ctx);
  const apiKey = resolveAgentApiKey(env);
  if (!apiKey) throw new ModelError("not_configured");
  return new AnthropicDriver({ apiKey });
}
