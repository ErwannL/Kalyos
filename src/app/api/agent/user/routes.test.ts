// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { readSse } from "@/lib/agents/core/test-helpers";
import { seedWorld } from "@/lib/agents/user/test-fixtures";

let db: Awaited<ReturnType<typeof createTestDb>>;
const jar = new Map<string, { value: string; options: Record<string, unknown> }>();

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db/client")>()), getDb: () => db }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => void jar.set(name, { value, options }),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const chatRoute = await import("./route");
const conversationRoute = await import("./conversation/route");
const feedbackRoute = await import("./feedback/route");
const actionRoute = await import("./actions/[id]/route");

const same = { origin: "http://localhost:3000", host: "localhost:3000" };
const post = (path: string, body: unknown, headers: Record<string, string> = same) =>
  new Request(`http://localhost:3000${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

beforeEach(async () => {
  db = await createTestDb();
  await seedWorld(db);
  jar.clear();
  vi.stubEnv("AGENT_MODEL_DRIVER", "fake");
  vi.stubEnv("NODE_ENV", "test");
});

describe("routes /api/agent/user", () => {
  it("les 4 fichiers déclarent leur caractère dynamique et exportent les bonnes méthodes", () => {
    expect(chatRoute.dynamic).toBe("force-dynamic");
    expect(conversationRoute.dynamic).toBe("force-dynamic");
    expect(feedbackRoute.dynamic).toBe("force-dynamic");
    expect(actionRoute.dynamic).toBe("force-dynamic");
    expect(typeof chatRoute.POST).toBe("function");
    expect(["GET", "POST", "DELETE"].every((m) => typeof (conversationRoute as Record<string, unknown>)[m] === "function")).toBe(true);
    expect(typeof feedbackRoute.POST).toBe("function");
    expect(typeof actionRoute.POST).toBe("function");
    // Aucune route ne parle au modèle autrement que par les handlers du socle.
    const src = readFileSync(join(process.cwd(), "src/app/api/agent/user/route.ts"), "utf8");
    expect(src).toContain("createAgentHandlers(userAgent).chat");
  });

  it("chat : une question de version passe par le modèle factice et l'outil, sans réseau", async () => {
    const res = await chatRoute.POST(post("/api/agent/user", { message: "Quelle est la dernière version d'Ascendrya ?", lang: "fr", path: "/" }));
    expect(res.status).toBe(200);
    const events = await readSse(res.body!);
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(["meta", "tool", "text", "sources", "done"]));
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toContain("v1.2.0");
    expect(jar.get("kalyos_agent")!.options).toMatchObject({ httpOnly: true });
  });

  it("conversation, avis, action inconnue, suppression", async () => {
    const events = await readSse((await chatRoute.POST(post("/api/agent/user", { message: "Quels sont vos jeux ?", lang: "fr" }))).body!);
    const meta = events.find((e) => e.type === "meta") as { messageId: string };
    const get = await conversationRoute.GET(new Request("http://localhost:3000/api/agent/user/conversation"));
    const json = (await get.json()) as { conversation: { messages: Array<{ role: string }> }; retentionDays: number };
    expect(json.conversation.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(json.retentionDays).toBe(30);

    expect((await feedbackRoute.POST(post("/api/agent/user/feedback", { messageId: meta.messageId, value: 1 }))).status).toBe(204);
    // L'agent n'a aucun outil d'action : aucune carte à confirmer.
    expect((await actionRoute.POST(post("/api/agent/user/actions/inconnue", { decision: "confirm" }), { params: Promise.resolve({ id: "inconnue" }) })).status).toBe(404);
    const del = await conversationRoute.DELETE(new Request("http://localhost:3000/api/agent/user/conversation?all=1", { method: "DELETE", headers: same }));
    expect(del.status).toBe(204);
  });

  it("production avec une clé mais sans AGENT_USER_ENABLED=1 : 503 not_configured, aucun appel réseau", async () => {
    vi.stubEnv("AGENT_MODEL_DRIVER", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AGENT_ANTHROPIC_API_KEY", "");
    vi.stubEnv("CLAUDE_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "cle-de-test-pas-une-vraie");
    vi.stubEnv("AGENT_USER_ENABLED", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("aucun appel réseau attendu"));
    try {
      const res = await chatRoute.POST(post("/api/agent/user", { message: "Bonjour", lang: "fr", path: "/" }));
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("not_configured");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("origine étrangère refusée (403) avant tout appel", async () => {
    const res = await chatRoute.POST(post("/api/agent/user", { message: "Bonjour", lang: "fr" }, { origin: "https://evil.example", host: "localhost:3000" }));
    expect(res.status).toBe(403);
    expect(jar.size).toBe(0);
  });
});
