// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { userAssistantEnabled } = await import("./enabled");
const { USER_AGENT_ENABLE_ENV } = await import("./enable-env");
const { userAgent } = await import("./agent");
const { getModelDriver } = await import("../core/drivers");
const { ModelError } = await import("../core/errors");
const { visitor } = await import("../core/test-helpers");

describe("mise en ligne de l'assistant du site", () => {
  const ctx = { lang: "fr" as const, principal: visitor() };
  const prod = { NODE_ENV: "production" };

  it("l'agent public déclare la variable de mise en ligne lue par le layout", () => {
    expect(USER_AGENT_ENABLE_ENV).toBe("AGENT_USER_ENABLED");
    expect(userAgent.enableEnv).toBe(USER_AGENT_ENABLE_ENV);
  });

  it("la clé de Localize seule ne publie pas l'assistant : ni widget, ni pilote pour les routes", () => {
    for (const key of ["ANTHROPIC_API_KEY", "CLAUDE_API_KEY", "AGENT_ANTHROPIC_API_KEY"]) {
      const env = { ...prod, [key]: "cle-de-test" };
      expect(userAssistantEnabled(env), key).toBe(false);
      expect(() => getModelDriver(userAgent, ctx, env), key).toThrow(ModelError);
    }
  });

  it("clé + AGENT_USER_ENABLED=1 : widget rendu et pilote Anthropic", () => {
    const env = { ...prod, ANTHROPIC_API_KEY: "cle-de-test", AGENT_USER_ENABLED: "1" };
    expect(userAssistantEnabled(env)).toBe(true);
    expect(getModelDriver(userAgent, ctx, env).name).toBe("anthropic");
  });

  it("AGENT_USER_ENABLED=1 sans clé, ou une autre valeur avec clé : fermé", () => {
    expect(userAssistantEnabled({ ...prod, AGENT_USER_ENABLED: "1" })).toBe(false);
    expect(userAssistantEnabled({ ...prod, ANTHROPIC_API_KEY: "cle-de-test", AGENT_USER_ENABLED: "0" })).toBe(false);
    expect(userAssistantEnabled({ ...prod, ANTHROPIC_API_KEY: "cle-de-test", AGENT_USER_ENABLED: "true" })).toBe(false);
  });

  it("modèle factice des tests et de la démo : rendu sans la variable, jamais en production sans E2E_TEST_ROUTES", () => {
    expect(userAssistantEnabled({ AGENT_MODEL_DRIVER: "fake", NODE_ENV: "test" })).toBe(true);
    expect(userAssistantEnabled({ AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production", E2E_TEST_ROUTES: "1" })).toBe(true);
    expect(userAssistantEnabled({ AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production" })).toBe(false);
  });
});
