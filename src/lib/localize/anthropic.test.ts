// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { DrizzleSeriesMemoryStore } from "./db-store";
import { SeriesMemoryService } from "@manga/series-memory";
import { MAX_OUTPUT_TOKENS, TranslationError, maxTokensFor, planBatches } from "./translator";

vi.mock("server-only", () => ({}));
const { AnthropicTranslator, DEFAULT_MODEL, createAnthropicClient, resolveAnthropicApiKey } = await import("./anthropic");

let memory: SeriesMemoryService;
beforeEach(async () => {
  const store = new DrizzleSeriesMemoryStore(await createTestDb());
  await store.upsertSeries({ id: "s", name: "S" });
  await store.upsertGlossaryEntry({ seriesId: "s", sourceTerm: "Mana", translations: { fr: "Essence" }, locked: true, avoid: { fr: ["Mana"] } });
  await store.upsertGlossaryEntry({ seriesId: "s", sourceTerm: "Unused", translations: { fr: "Inutilisé" } });
  await store.upsertCharacter({ seriesId: "s", sourceName: "Kira", names: { fr: "Kira" }, gender: "female", register: "tutoiement" });
  await store.upsertExpression({ seriesId: "s", source: "Let's go", renderings: { fr: "On y va" } });
  memory = new SeriesMemoryService({ store, seriesId: "s" });
});

type Create = (p: { model: string; max_tokens: number; system: string; messages: { role: "user"; content: string }[] }) => Promise<{
  content: { type: string; text?: string }[];
  stop_reason?: string | null;
  usage: { input_tokens: number; output_tokens: number };
}>;

function client(reply: string | ((p: Parameters<Create>[0]) => string), usage = { input_tokens: 100, output_tokens: 40 }, stop: string | null = "end_turn") {
  const create = vi.fn<Create>(async (p) => ({
    content: [{ type: "text", text: typeof reply === "function" ? reply(p) : reply }],
    stop_reason: stop,
    usage,
  }));
  return { create, client: { messages: { create } } };
}
const json = (t: Array<{ id: string; text: string }>) => JSON.stringify({ translations: t });

describe("AnthropicTranslator (client mocké, aucun appel réseau)", () => {
  it("modèle par défaut claude-haiku-5-5, configurable ; prompt avec glossaire pertinent, personnage et expression", async () => {
    const { create, client: c } = client(json([{ id: "1", text: "Kira : on y va, Essence !" }]));
    const t = new AnthropicTranslator({ client: c });
    const out = await t.translate({
      targetLang: "fr",
      items: [{ id: "e1", source: "Kira: Let's go, Mana!" }],
      memory,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const p = create.mock.calls[0]![0];
    expect(p.model).toBe(DEFAULT_MODEL);
    expect(DEFAULT_MODEL).toBe("claude-haiku-5-5");
    expect(p.system).toContain("« Mana » → « Essence »");
    expect(p.system).toContain("terme verrouillé");
    expect(p.system).toContain("« Kira » → « Kira »");
    expect(p.system).toContain("genre : female");
    expect(p.system).toContain("« Let's go » → « On y va »");
    expect(p.system).not.toContain("Unused"); // terme absent des textes : non rappelé
    expect(p.messages[0]!.content).toContain("Kira: Let's go, Mana!");
    expect(out.items).toEqual([{ id: "e1", text: "Kira : on y va, Essence !" }]);
    expect(out.usage).toEqual({ inputTokens: 100, outputTokens: 40 });
  });

  it("LOCALIZE_MODEL et option model", async () => {
    const { create, client: c } = client(json([{ id: "1", text: "x" }]));
    vi.stubEnv("LOCALIZE_MODEL", "mon-modele");
    await new AnthropicTranslator({ client: c }).translate({ targetLang: "fr", items: [{ id: "a", source: "x" }], memory });
    expect(create.mock.calls[0]![0].model).toBe("mon-modele");
    await new AnthropicTranslator({ client: c, model: "autre" }).translate({ targetLang: "fr", items: [{ id: "a", source: "x" }], memory });
    expect(create.mock.calls[1]![0].model).toBe("autre");
    vi.unstubAllEnvs();
  });

  it("JSON invalide, structure inattendue, id manquant ou inconnu : erreur", async () => {
    const run = (reply: string) =>
      new AnthropicTranslator({ client: client(reply).client }).translate({ targetLang: "fr", items: [{ id: "a", source: "x" }, { id: "b", source: "y" }], memory });
    await expect(run("pas du json")).rejects.toThrow(TranslationError);
    await expect(run('{"translations":"non"}')).rejects.toThrow(/structure/);
    await expect(run(json([{ id: "1", text: "x" }]))).rejects.toThrow(/incomplète/);
    await expect(run(json([{ id: "1", text: "x" }, { id: "9", text: "y" }]))).rejects.toThrow(/identifiants/);
    await expect(run(json([{ id: "1", text: "x" }, { id: "1", text: "y" }]))).rejects.toThrow(/identifiants/);
  });

  it("réponse tronquée (max_tokens) : erreur, mais la consommation est tout de même décomptée", async () => {
    const onUsage = vi.fn();
    const c = client(json([{ id: "1", text: "x" }]), { input_tokens: 7, output_tokens: 8 }, "max_tokens").client;
    await expect(new AnthropicTranslator({ client: c }).translate({ targetLang: "fr", items: [{ id: "a", source: "x" }], memory, onUsage })).rejects.toThrow(/tronquée/);
    expect(onUsage).toHaveBeenCalledWith({ inputTokens: 7, outputTokens: 8 });
  });

  it("max_tokens proportionnel au lot et plafonné à 2048", async () => {
    expect(maxTokensFor([{ id: "a", source: "Hi" }])).toBeLessThan(300);
    expect(maxTokensFor([{ id: "a", source: "x".repeat(100_000) }])).toBe(MAX_OUTPUT_TOKENS);
    const items = Array.from({ length: 45 }, (_, i) => ({ id: `i${i}`, source: "Une phrase d'exemple assez longue pour peser. ".repeat(3) }));
    const { create, client: c } = client((p) => {
      const ids = (JSON.parse(p.messages[0]!.content.split("\n")[1]!) as { id: string }[]).map((x) => x.id);
      return json(ids.map((id) => ({ id, text: "t" })));
    });
    const out = await new AnthropicTranslator({ client: c }).translate({ targetLang: "fr", items, memory });
    expect(out.items).toHaveLength(45);
    for (const call of create.mock.calls) expect(call[0].max_tokens).toBeLessThanOrEqual(MAX_OUTPUT_TOKENS);
    // Lots de 20 entrées au maximum.
    expect(planBatches(items).every((b) => b.length <= 20)).toBe(true);
    expect(create.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(out.items.map((i) => i.id)).toEqual(items.map((i) => i.id));
  });

  it("ConsistencyChecker appliqué : terme verrouillé remplacé", async () => {
    const c = client(json([{ id: "1", text: "Ouvre le portail de Mana" }])).client;
    const out = await new AnthropicTranslator({ client: c }).translate({ targetLang: "fr", items: [{ id: "a", source: "Open the Mana gate" }], memory });
    expect(out.items).toEqual([{ id: "a", text: "Ouvre le portail de Essence" }]);
    expect(out.warnings[0]).toMatchObject({ itemId: "a", term: "Mana", resolution: "replaced" });
  });

  it("placeholders non préservés : entrée rejetée, les autres appliquées", async () => {
    const c = client(json([{ id: "1", text: "Salut {1}" }, { id: "2", text: "Bonjour <b>toi</>" }])).client;
    const out = await new AnthropicTranslator({ client: c }).translate({
      targetLang: "fr",
      items: [{ id: "a", source: "Hello {0}" }, { id: "b", source: "Hi <b>you</>" }],
      memory,
    });
    expect(out.items).toEqual([{ id: "b", text: "Bonjour <b>toi</>" }]);
    expect(out.rejected).toEqual([{ id: "a", reason: expect.stringContaining("{0}") }]);
  });
});

describe("authentification de l'API (aucun appel réseau : fetch factice)", () => {
  it("envoie la clé en x-api-key, jamais en Authorization: Bearer", async () => {
    const seen: Headers[] = [];
    const urls: string[] = [];
    const fakeFetch = (async (url: unknown, init?: RequestInit) => {
      urls.push(String(url));
      seen.push(new Headers(init?.headers));
      return new Response(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "m", content: [], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "jeton-bearer-a-ignorer");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://proxy.invalid");
    const c = createAnthropicClient("cle-de-test", fakeFetch);
    await c.messages.create({ model: "m", max_tokens: 1, system: "s", messages: [{ role: "user", content: "x" }] });
    vi.unstubAllEnvs();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.get("x-api-key")).toBe("cle-de-test");
    expect(seen[0]?.get("authorization")).toBeNull();
    expect(urls[0]?.startsWith("https://api.anthropic.com/")).toBe(true);
  });

  it("lit CLAUDE_API_KEY en repli d'ANTHROPIC_API_KEY", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("CLAUDE_API_KEY", "cle-repli");
    expect(resolveAnthropicApiKey()).toBe("cle-repli");
    vi.stubEnv("ANTHROPIC_API_KEY", "cle-principale");
    expect(resolveAnthropicApiKey()).toBe("cle-principale");
    vi.unstubAllEnvs();
  });

  it("sans ANTHROPIC_API_KEY, le client par défaut est refusé avec un message clair", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("CLAUDE_API_KEY", "");
    expect(() => new AnthropicTranslator()).toThrow(TranslationError);
    vi.unstubAllEnvs();
  });
});
