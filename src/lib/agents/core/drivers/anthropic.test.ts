// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ModelError } from "../errors";
import type { ModelRequest } from "../types";

vi.mock("server-only", () => ({}));
const { AnthropicDriver, resolveAgentApiKey } = await import("./anthropic");

const sse = (events: Array<[string, unknown]>) =>
  events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join("");

const textStream = (text: string) =>
  sse([
    ["message_start", { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 5, cache_creation_input_tokens: 2 } } }],
    ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
    ...text.split(" ").map((w, i): [string, unknown] => ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: (i ? " " : "") + w } }]),
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    ["content_block_start", { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "toolu_1", name: "lookupPage", input: {} } }],
    ["content_block_delta", { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '{"query":"jeux"}' } }],
    ["content_block_stop", { type: "content_block_stop", index: 1 }],
    ["message_delta", { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 12 } }],
    ["message_stop", { type: "message_stop" }],
  ]);

const req: ModelRequest = {
  model: "claude-haiku-5-5",
  system: [{ text: "Bloc stable", cache: true }, { text: "Bloc variable" }],
  tools: [{ name: "lookupPage", description: "d", input_schema: { type: "object", properties: {} } }],
  messages: [{ role: "user", content: "Bonjour" }],
  maxTokens: 512,
  effort: "low",
};

function mockFetch(handler: (init: RequestInit, url: string) => Response) {
  const calls: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    return handler(init ?? {}, String(input));
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("AnthropicDriver (fetch simulé, aucun réseau)", () => {
  it("envoie la clé en x-api-key, sans Authorization ni paramètres refusés par ces modèles", async () => {
    const { fetchImpl, calls } = mockFetch(() => new Response(textStream("Voici les jeux"), { headers: { "content-type": "text/event-stream" } }));
    const driver = new AnthropicDriver({ apiKey: "sk-test-secret", fetch: fetchImpl });
    const deltas: string[] = [];
    await driver.streamTurn(req, (d) => deltas.push(d));

    const call = calls[0]!;
    expect(call.url).toMatch(/\/v1\/messages$/);
    expect(call.headers.get("x-api-key")).toBe("sk-test-secret");
    expect(call.headers.get("authorization")).toBeNull();
    const body = call.body;
    expect(body).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 512,
      stream: true,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "Bonjour" }],
      system: [
        { type: "text", text: "Bloc stable", cache_control: { type: "ephemeral" } },
        { type: "text", text: "Bloc variable" },
      ],
    });
    for (const forbidden of ["temperature", "top_p", "top_k", "thinking", "tool_choice"]) expect(body, forbidden).not.toHaveProperty(forbidden);
    expect((body.system as Array<Record<string, unknown>>)[1]).not.toHaveProperty("cache_control");
    expect(deltas.join("")).toBe("Voici les jeux");
  });

  it("renvoie le contenu tel quel, l'arrêt et l'usage (cache compris)", async () => {
    const { fetchImpl } = mockFetch(() => new Response(textStream("Salut"), { headers: { "content-type": "text/event-stream" } }));
    const turn = await new AnthropicDriver({ apiKey: "k", fetch: fetchImpl }).streamTurn(req, () => undefined);
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.model).toBe("claude-haiku-5-5");
    expect(turn.content.map((b) => b.type)).toEqual(["text", "tool_use"]);
    expect(turn.content[1]).toMatchObject({ type: "tool_use", id: "toolu_1", name: "lookupPage", input: { query: "jeux" } });
    expect(turn.usage).toEqual({ inputTokens: 10, outputTokens: 12, cacheReadTokens: 5, cacheWriteTokens: 2 });
  });

  const errorResponse = (status: number) => () =>
    new Response(JSON.stringify({ type: "error", error: { type: "x", message: "détail sk-test-secret" } }), {
      status,
      headers: { "content-type": "application/json", "x-should-retry": "false" },
    });

  it.each([
    [429, "rate_limited"],
    [401, "not_configured"],
    [403, "not_configured"],
    [500, "model_error"],
    [400, "model_error"],
  ])("HTTP %i devient une ModelError « %s » sans la clé", async (status, code) => {
    const { fetchImpl } = mockFetch(errorResponse(status));
    const err = await new AnthropicDriver({ apiKey: "sk-test-secret", fetch: fetchImpl }).streamTurn(req, () => undefined).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ModelError);
    expect(err).toMatchObject({ code, status });
    expect((err as Error).message).not.toContain("sk-test-secret");
  });

  it("erreur réseau : ModelError model_error", async () => {
    const fetchImpl = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const err = await new AnthropicDriver({ apiKey: "k", fetch: fetchImpl }).streamTurn(req, () => undefined).catch((e: unknown) => e);
    expect(err).toMatchObject({ name: "ModelError", code: "model_error" });
  }, 20_000);

  it("sans clé : not_configured", () => {
    const saved = { ...process.env };
    delete process.env.AGENT_ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.CLAUDE_API_KEY;
    try {
      expect(() => new AnthropicDriver()).toThrow(ModelError);
    } finally {
      Object.assign(process.env, saved);
    }
  });

  it("clé : AGENT_ANTHROPIC_API_KEY d'abord, puis la clé commune", () => {
    const saved = { ...process.env };
    process.env.ANTHROPIC_API_KEY = "commune";
    delete process.env.AGENT_ANTHROPIC_API_KEY;
    try {
      expect(resolveAgentApiKey()).toBe("commune");
      process.env.AGENT_ANTHROPIC_API_KEY = "dediee";
      expect(resolveAgentApiKey()).toBe("dediee");
    } finally {
      process.env = saved;
    }
  });
});
