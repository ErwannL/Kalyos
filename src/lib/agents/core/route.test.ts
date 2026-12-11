// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { agentMessages } from "@/db/schema";
import { makeAgent, readSse } from "./test-helpers";

let db: Awaited<ReturnType<typeof createTestDb>>;
const jar = new Map<string, { value: string; options: Record<string, unknown> }>();

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db/client")>()), getDb: () => db }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => void jar.set(name, { value, options }),
  }),
}));
const { createAgentHandlers } = await import("./route");

const agent = makeAgent({ scripted: () => ({ say: "Réponse factice." }) });
const handlers = createAgentHandlers(agent);
const post = (path: string, body: unknown, headers: Record<string, string> = { origin: "http://localhost:3000", host: "localhost:3000" }) =>
  new Request(`http://localhost:3000${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

beforeEach(async () => {
  db = await createTestDb();
  jar.clear();
  vi.stubEnv("AGENT_MODEL_DRIVER", "fake");
  vi.stubEnv("NODE_ENV", "test");
});

describe("createAgentHandlers", () => {
  it("chat : flux SSE, en-têtes, cookie visiteur httpOnly posé à la première question", async () => {
    const res = await handlers.chat.POST(post("/api/agent/test", { message: "Salut", lang: "fr" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store, no-transform");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    const events = await readSse(res.body!);
    expect(events.map((e) => e.type)).toEqual(["meta", "text", "done"]);

    const cookie = jar.get("kalyos_agent")!;
    expect(cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86400 });
    // La valeur du cookie n'est jamais stockée.
    const stored = JSON.stringify(await db.$client.execute("select * from agent_conversations"));
    expect(stored).not.toContain(cookie.value);
    expect(await db.select().from(agentMessages)).toHaveLength(2);
  });

  it("origine étrangère : 403 sans cookie posé ; corps illisible : 400 ; corps trop gros : 400", async () => {
    const bad = await handlers.chat.POST(post("/api/agent/test", { message: "x", lang: "fr" }, { origin: "https://evil.example", host: "localhost:3000" }));
    expect(bad.status).toBe(403);
    expect(jar.size).toBe(0);
    expect((await handlers.chat.POST(post("/api/agent/test", "{pas du json"))).status).toBe(400);
    expect((await handlers.chat.POST(post("/api/agent/test", { message: "x".repeat(20_000), lang: "fr" }))).status).toBe(400);
  });

  it("GET conversation sans cookie : null, sans créer de cookie ; puis la conversation après une question", async () => {
    const empty = await handlers.conversation.GET(new Request("http://localhost:3000/api/agent/test/conversation"));
    expect(await empty.json()).toEqual({ conversation: null, retentionDays: 30 });
    expect(jar.size).toBe(0);
    await readSse((await handlers.chat.POST(post("/api/agent/test", { message: "Salut", lang: "fr" }))).body!);
    const res = await handlers.conversation.GET(new Request("http://localhost:3000/api/agent/test/conversation"));
    const json = (await res.json()) as { conversation: { messages: unknown[] } };
    expect(json.conversation.messages).toHaveLength(2);
  });

  it("agent staff sans session : 401", async () => {
    const admin = createAgentHandlers(makeAgent({ id: "admin", audience: "staff" }));
    const res = await admin.chat.POST(post("/api/agent/admin", { message: "Salut", lang: "fr" }));
    expect(res.status).toBe(401);
    expect(jar.size).toBe(0);
  });

  it("limite horaire : 429 avec Retry-After", async () => {
    const limited = createAgentHandlers(makeAgent({ limits: { messagesPerHour: 1 }, scripted: () => ({ say: "ok" }) }));
    await readSse((await limited.chat.POST(post("/api/agent/test", { message: "a", lang: "fr" }))).body!);
    const res = await limited.chat.POST(post("/api/agent/test", { message: "b", lang: "fr" }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("DELETE ?all=1 puis feedback et action sans rien : réponses propres", async () => {
    await readSse((await handlers.chat.POST(post("/api/agent/test", { message: "Salut", lang: "fr" }))).body!);
    const del = await handlers.conversation.DELETE(new Request("http://localhost:3000/api/agent/test/conversation?all=1", { method: "DELETE", headers: { origin: "http://localhost:3000", host: "localhost:3000" } }));
    expect(del.status).toBe(204);
    expect(await db.select().from(agentMessages)).toHaveLength(0);
    const act = await handlers.action.POST(post("/api/agent/test/actions/x", { decision: "confirm" }), { params: Promise.resolve({ id: "x" }) });
    expect(act.status).toBe(404);
    const fb = await handlers.feedback.POST(post("/api/agent/test/feedback", { messageId: "x", value: 1 }));
    expect(fb.status).toBe(404);
  });
});
