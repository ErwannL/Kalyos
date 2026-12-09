// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { subscriptions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { checkCronAuth } from "./cron-auth";
import { confirmationEmail } from "./emails";
import { hashToken, newToken } from "./tokens";

vi.mock("server-only", () => ({}));
let db: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));
const cron = await import("@/app/api/cron/purge-abonnements/route");
const oneClick = await import("@/app/api/abonnement/desinscrire/route");

const old = new Date(Date.now() - 8 * 86_400_000);
const add = (id: string, createdAt: Date, unsub = `u${id}`) =>
  db.insert(subscriptions).values({ id, email: `${id}@x.fr`, gameId: null, consentTextVersion: "v", consentAt: createdAt, confirmTokenHash: `c${id}`, unsubscribeTokenHash: unsub, source: "accueil", createdAt });
const req = (auth?: string) => new Request("http://x/api/cron/purge-abonnements", { headers: auth ? { authorization: auth } : {} });

beforeEach(async () => {
  db = await createTestDb();
  vi.unstubAllEnvs();
});

describe("route cron de purge", () => {
  it("503 si CRON_SECRET est absent", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await cron.GET(req("Bearer x"))).status).toBe(503);
  });
  it("401 si l'en-tête est absent ou faux, rien n'est purgé", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    await add("vieille", old);
    expect((await cron.GET(req())).status).toBe(401);
    expect((await cron.GET(req("Bearer faux"))).status).toBe(401);
    expect((await cron.GET(req("s3cret"))).status).toBe(401);
    expect(await db.select().from(subscriptions)).toHaveLength(1);
  });
  it("200 avec le bon secret : purge les inscriptions expirées", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    await add("vieille", old);
    await add("recente", new Date());
    const res = await cron.GET(req("Bearer s3cret"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ purged: 1 });
    expect(await db.select().from(subscriptions)).toHaveLength(1);
  });
  it("checkCronAuth", () => {
    expect(checkCronAuth("Bearer a", undefined)).toBe(503);
    expect(checkCronAuth("Bearer a", "a")).toBe(200);
    expect(checkCronAuth("Bearer b", "a")).toBe(401);
  });
});

describe("List-Unsubscribe (RFC 8058)", () => {
  it("l'e-mail porte les deux en-têtes", () => {
    const m = confirmationEmail({ base: "https://k.test", confirmToken: "a", unsubscribeToken: "tok" });
    expect(m.headers["List-Unsubscribe"]).toBe("<https://k.test/api/abonnement/desinscrire?token=tok>");
    expect(m.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });
  it("POST one-click supprime la ligne ; sans corps RFC ou jeton invalide : 400", async () => {
    const t = newToken();
    await add("a", new Date(), hashToken(t));
    const url = `http://x/api/abonnement/desinscrire?token=${t}`;
    expect((await oneClick.POST(new Request(url, { method: "POST", body: "" }))).status).toBe(400);
    expect(await db.select().from(subscriptions)).toHaveLength(1);
    expect((await oneClick.POST(new Request("http://x/api/abonnement/desinscrire?token=court", { method: "POST", body: "List-Unsubscribe=One-Click" }))).status).toBe(400);
    const ok = await oneClick.POST(new Request(url, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } }));
    expect(ok.status).toBe(200);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
  });
});
