// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTestDb } from "@/db/test-db";
import { defineAgent } from "./agent";
import { defineTool, executeTool, toApiTool } from "./tool";
import { actionTool, boomTool, NOW, player, playerTool, publicTool, resetTrace, staff, staffTool, trace, visitor } from "./test-helpers";
import type { ToolContext } from "./types";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
  resetTrace();
});
const ctx = (principal: ToolContext["principal"], confirmed = false): ToolContext => ({ db, principal, lang: "fr", now: NOW, confirmed });

describe("executeTool : accès", () => {
  it("public : tout le monde", async () => {
    for (const p of [visitor(), player("p1"), staff("u1")]) {
      const r = await executeTool(publicTool, { query: "a" }, ctx(p));
      expect(r.ok).toBe(true);
    }
  });

  it("player : un visiteur ou un staff reçoit login_required, sans appel à run", async () => {
    for (const p of [visitor(), staff("u1")]) {
      const r = await executeTool(playerTool, {}, ctx(p));
      expect(r).toMatchObject({ ok: false, error: "login_required", isError: true });
      expect(JSON.parse(r.content)).toEqual({ ok: false, error: "login_required" });
    }
    expect(trace.runs).toEqual([]);
    expect((await executeTool(playerTool, {}, ctx(player("p1")))).ok).toBe(true);
  });

  it("staff : visiteur, joueur ou rôle non admis reçoivent forbidden", async () => {
    for (const p of [visitor(), player("p1"), staff("u2", "editor")]) {
      expect(await executeTool(staffTool, {}, ctx(p))).toMatchObject({ ok: false, error: "forbidden" });
    }
    expect(trace.runs).toEqual([]);
    expect((await executeTool(staffTool, {}, ctx(staff("u1", "owner")))).ok).toBe(true);
  });
});

describe("executeTool : entrée, exceptions, confirmation", () => {
  it("entrée invalide : invalid_input, run non appelé", async () => {
    for (const bad of [{}, { query: "" }, { query: 3 }, { query: "x".repeat(81) }, null, "texte"]) {
      expect(await executeTool(publicTool, bad, ctx(visitor()))).toMatchObject({ ok: false, error: "invalid_input" });
    }
    expect(trace.runs).toEqual([]);
  });

  it("exception de run : tool_failed, le détail n'est jamais renvoyé au modèle", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await executeTool(boomTool, {}, ctx(visitor()));
    expect(r).toMatchObject({ ok: false, error: "tool_failed", isError: true });
    expect(r.content).not.toContain("hunter2");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("outil confirm: run n'est JAMAIS appelé sans confirmation, puis l'est avec ctx.confirmed", async () => {
    const pending = await executeTool(actionTool, { name: "Nouveau" }, ctx(player("p1")));
    expect(pending).toMatchObject({ ok: true, pending: { input: { name: "Nouveau" } } });
    expect(JSON.parse(pending.content)).toEqual({ ok: true, status: "pending_confirmation" });
    expect(trace.runs).toEqual([]);

    // L'accès et l'entrée sont contrôlés avant même la mise en attente.
    expect(await executeTool(actionTool, { name: "x" }, ctx(visitor()))).toMatchObject({ error: "login_required" });
    expect(await executeTool(actionTool, {}, ctx(player("p1")))).toMatchObject({ error: "invalid_input" });
    expect(trace.runs).toEqual([]);

    const done = await executeTool(actionTool, { name: "Nouveau" }, ctx(player("p1"), true));
    expect(done.ok).toBe(true);
    expect(trace.confirmedRuns).toBe(1);
  });

  it("renvoie les sources, et l'enveloppe de données non fiables", async () => {
    const r = await executeTool(publicTool, { query: "jeux" }, ctx(visitor()));
    expect(r.sources).toEqual([{ kind: "page", title: "Page jeux", url: "/page", ref: "jeux" }]);
    const body = JSON.parse(r.content);
    expect(body).toMatchObject({ ok: true, data: { found: true } });
    expect(body.notice).toMatch(/données du site/);
  });
});

describe("defineTool, toApiTool, defineAgent", () => {
  it("convertit le schéma zod en JSON Schema d'outil", () => {
    const api = toApiTool(publicTool);
    expect(api.name).toBe("lookupPage");
    expect(api.input_schema).toMatchObject({ type: "object", required: ["query"], properties: { query: { type: "string", maxLength: 80 } } });
    expect(api.input_schema).not.toHaveProperty("$schema");
  });

  it("confirm sans summarize est refusé", () => {
    expect(() => defineTool({ name: "a", description: "d", input: z.object({}), access: "staff", confirm: true, run: async () => ({ data: 1 }) })).toThrow(/summarize/);
  });

  it("defineAgent valide l'identifiant et l'unicité des noms d'outils", () => {
    const base = { audience: "public" as const, instructions: () => "", tools: [publicTool] };
    expect(() => defineAgent({ ...base, id: "Bad" })).toThrow(/identifiant/);
    expect(() => defineAgent({ ...base, id: "1x" })).toThrow();
    expect(() => defineAgent({ ...base, id: "ok-1", tools: [publicTool, publicTool] })).toThrow(/deux fois/);
    expect(defineAgent({ ...base, id: "ok-1" }).id).toBe("ok-1");
  });

  it("defineAgent refuse un enableEnv qui n'est pas un nom de variable d'environnement", () => {
    const base = { id: "ok", audience: "public" as const, instructions: () => "", tools: [publicTool] };
    expect(() => defineAgent({ ...base, enableEnv: "agent enabled" })).toThrow(/enableEnv/);
    expect(() => defineAgent({ ...base, enableEnv: "" })).toThrow(/enableEnv/);
    expect(defineAgent({ ...base, enableEnv: "AGENT_OK_ENABLED" }).enableEnv).toBe("AGENT_OK_ENABLED");
  });
});
