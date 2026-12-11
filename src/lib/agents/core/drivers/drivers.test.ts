// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { ModelError } from "../errors";
import { makeAgent, visitor } from "../test-helpers";
import type { ModelRequest, ScriptedInput } from "../types";
import { createScriptedDriver } from "./scripted";

vi.mock("server-only", () => ({}));
const { agentEnabled, agentsEnabled, defaultBrain, fakeDriverAllowed, getModelDriver } = await import("./index");

const baseReq = (messages: Anthropic.MessageParam[]): ModelRequest => ({
  model: "x",
  system: [{ text: "s" }],
  tools: [{ name: "lookupPage", description: "d", input_schema: { type: "object" } }],
  messages,
  maxTokens: 100,
  effort: "low",
});

describe("pilote scripté", () => {
  it("reconstruit la question et les résultats d'outils du tour courant", async () => {
    const seen: ScriptedInput[] = [];
    const driver = createScriptedDriver((i) => {
      seen.push(i);
      return i.round === 0 ? { say: "Je cherche. ", call: [{ name: "lookupPage", input: { query: "q" } }] } : { say: "Voilà." };
    }, { lang: "fr", principal: visitor() });

    const deltas: string[] = [];
    const t1 = await driver.streamTurn(baseReq([{ role: "user", content: "Ancienne" }, { role: "assistant", content: "Réponse" }, { role: "user", content: "Quoi de neuf ?" }]), (d) => deltas.push(d));
    expect(seen[0]).toMatchObject({ question: "Quoi de neuf ?", round: 0, results: [], tools: ["lookupPage"], lang: "fr" });
    expect(t1.stopReason).toBe("tool_use");
    expect(t1.model).toBe("scripted");
    expect(deltas.join("")).toBe("Je cherche. ");
    const use = t1.content.find((b) => b.type === "tool_use") as Anthropic.ToolUseBlock;

    const t2 = await driver.streamTurn(
      baseReq([
        { role: "user", content: "Quoi de neuf ?" },
        { role: "assistant", content: t1.content as Anthropic.ContentBlockParam[] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: use.id, content: JSON.stringify({ ok: true, data: { a: 1 } }) }] },
      ]),
      () => undefined,
    );
    expect(seen[1]).toMatchObject({ round: 1, results: [{ name: "lookupPage", input: { query: "q" }, output: { ok: true, data: { a: 1 } } }] });
    expect(t2.stopReason).toBe("end_turn");
    expect(t2.usage.inputTokens).toBeGreaterThan(0);
  });

  it("identifiants d'appel uniques et texte découpé en petits morceaux", async () => {
    const driver = createScriptedDriver(() => ({ say: "x".repeat(100), call: [{ name: "a", input: {} }, { name: "a", input: {} }] }), { lang: "fr", principal: visitor() });
    const deltas: string[] = [];
    const t = await driver.streamTurn(baseReq([{ role: "user", content: "q" }]), (d) => deltas.push(d));
    expect(deltas.length).toBeGreaterThan(1);
    const ids = t.content.filter((b) => b.type === "tool_use").map((b) => (b as Anthropic.ToolUseBlock).id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("choix du pilote", () => {
  const agent = makeAgent({ scripted: () => ({ say: "Réponse de l'agent" }) });
  const ctx = { lang: "fr" as const, principal: visitor() };

  it("le pilote factice n'est honoré que hors production ou avec E2E_TEST_ROUTES=1", () => {
    expect(fakeDriverAllowed({ AGENT_MODEL_DRIVER: "fake", NODE_ENV: "development" })).toBe(true);
    expect(fakeDriverAllowed({ AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production" })).toBe(false);
    expect(fakeDriverAllowed({ AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production", E2E_TEST_ROUTES: "1" })).toBe(true);
    expect(fakeDriverAllowed({ NODE_ENV: "development" })).toBe(false);
  });

  it("factice : utilise agent.scripted, sinon le cerveau par défaut", async () => {
    const env = { AGENT_MODEL_DRIVER: "fake", NODE_ENV: "test" };
    expect(getModelDriver(agent, ctx, env).name).toBe("scripted");
    const t = await getModelDriver({}, ctx, env).streamTurn(baseReq([{ role: "user", content: "q" }]), () => undefined);
    expect(JSON.stringify(t.content)).toContain("factice");
    expect(defaultBrain({ lang: "en" } as ScriptedInput).say).toMatch(/fake model/);
  });

  it("production sans clé : not_configured même avec AGENT_MODEL_DRIVER=fake", () => {
    const saved = { ...process.env };
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.CLAUDE_API_KEY;
    try {
      const env = { AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production" };
      expect(() => getModelDriver(agent, ctx, env)).toThrow(ModelError);
      expect(agentsEnabled(env)).toBe(false);
      expect(agentsEnabled({ AGENT_MODEL_DRIVER: "fake", NODE_ENV: "test" })).toBe(true);
      expect(agentsEnabled({ AGENT_ANTHROPIC_API_KEY: "k", NODE_ENV: "production" })).toBe(true);
    } finally {
      process.env = saved;
    }
  });

  it("avec clé : pilote Anthropic", () => {
    expect(getModelDriver(agent, ctx, { AGENT_ANTHROPIC_API_KEY: "k", NODE_ENV: "production" }).name).toBe("anthropic");
  });

  describe("mise en ligne explicite (enableEnv)", () => {
    const gated = makeAgent({ enableEnv: "AGENT_X_ENABLED", scripted: () => ({ say: "ok" }) });
    const prod = { NODE_ENV: "production" };

    it("une clé seule ne met pas l'agent en ligne : pas de pilote, pas d'appel au modèle", () => {
      for (const key of ["AGENT_ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_API_KEY"]) {
        const env = { ...prod, [key]: "k" };
        expect(agentEnabled(gated, env), key).toBe(false);
        expect(() => getModelDriver(gated, ctx, env), key).toThrow(ModelError);
        // La clé reste disponible pour les autres usages : seul CET agent est fermé.
        expect(agentsEnabled(env), key).toBe(true);
        expect(agentEnabled(agent, env), key).toBe(true);
      }
    });

    it("seule la valeur « 1 » ouvre l'agent, et seulement avec une clé", () => {
      for (const value of ["", "0", "true", "on", "yes", "2"]) {
        expect(agentEnabled(gated, { ...prod, ANTHROPIC_API_KEY: "k", AGENT_X_ENABLED: value }), JSON.stringify(value)).toBe(false);
      }
      expect(agentEnabled(gated, { ...prod, ANTHROPIC_API_KEY: "k", AGENT_X_ENABLED: "1" })).toBe(true);
      expect(agentEnabled(gated, { ...prod, ANTHROPIC_API_KEY: "k", AGENT_X_ENABLED: " 1 " })).toBe(true);
      expect(getModelDriver(gated, ctx, { ...prod, ANTHROPIC_API_KEY: "k", AGENT_X_ENABLED: "1" }).name).toBe("anthropic");
      // La variable sans clé ne suffit pas.
      expect(agentEnabled(gated, { ...prod, AGENT_X_ENABLED: "1" })).toBe(false);
      expect(() => getModelDriver(gated, ctx, { ...prod, AGENT_X_ENABLED: "1" })).toThrow(ModelError);
    });

    it("la variable d'un autre agent n'ouvre pas celui-ci", () => {
      expect(agentEnabled(gated, { ...prod, ANTHROPIC_API_KEY: "k", AGENT_USER_ENABLED: "1" })).toBe(false);
    });

    it("le modèle factice (tests, démo) ne dépend pas de la variable ; en production il reste refusé sans E2E_TEST_ROUTES", () => {
      expect(agentEnabled(gated, { AGENT_MODEL_DRIVER: "fake", NODE_ENV: "test" })).toBe(true);
      expect(getModelDriver(gated, ctx, { AGENT_MODEL_DRIVER: "fake", NODE_ENV: "test" }).name).toBe("scripted");
      expect(agentEnabled(gated, { AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production", E2E_TEST_ROUTES: "1" })).toBe(true);
      expect(agentEnabled(gated, { AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production" })).toBe(false);
      expect(agentEnabled(gated, { AGENT_MODEL_DRIVER: "fake", NODE_ENV: "production", AGENT_X_ENABLED: "1" })).toBe(false);
    });
  });
});

