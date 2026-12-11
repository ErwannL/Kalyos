// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const send = vi.fn();
vi.mock("@/lib/agents/admin/weekly", () => ({ sendWeeklySummary: (...a: unknown[]) => send(...a) }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));

import { GET } from "./route";

const req = (auth?: string) => new Request("http://localhost/api/cron/resume-hebdo", { headers: auth ? { authorization: auth } : {} });

afterEach(() => {
  vi.unstubAllEnvs();
  send.mockReset();
});

describe("GET /api/cron/resume-hebdo", () => {
  it("503 sans CRON_SECRET", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(req("Bearer x"))).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });
  it("401 sans secret ou avec un mauvais secret", async () => {
    vi.stubEnv("CRON_SECRET", "bon");
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer mauvais"))).status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });
  it("200 avec le bon secret, sans cache", async () => {
    vi.stubEnv("CRON_SECRET", "bon");
    send.mockResolvedValue({ discord: "skipped", mails: { sent: 0, failed: 0 } });
    const res = await GET(req("Bearer bon"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ discord: "skipped", mails: { sent: 0, failed: 0 } });
  });
});
