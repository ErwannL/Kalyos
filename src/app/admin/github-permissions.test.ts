// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/db/test-db";
import { users, type Role } from "@/db/schema";

let role: Role = "editor";
let sessionId = "me";
const FORBIDDEN = new Error("FORBIDDEN");
vi.mock("@/lib/auth/guards", () => ({
  requireUser: async () => ({ id: sessionId, name: "Test", role, locale: "fr" }),
  requireRole: async (r: Role) => {
    if (role !== r) throw FORBIDDEN;
    return { id: sessionId, name: "Test", role, locale: "fr" };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
let db: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));

const { saveMemberGithubAction } = await import("./utilisateurs/actions");
const { setMyGithubPublicAction } = await import("./github-actions");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const get = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]!;

beforeEach(async () => {
  db = await createTestDb();
  role = "editor";
  sessionId = "me";
  const now = new Date();
  await db.insert(users).values([
    { id: "me", email: "me@x.test", name: "Moi", passwordHash: "x", role: "editor", createdAt: now, githubUsername: "moi", githubVerifiedAt: now },
    { id: "other", email: "o@x.test", name: "Autre", passwordHash: "x", role: "editor", createdAt: now, githubUsername: "autre", githubVerifiedAt: now },
  ]);
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ login: "Nouveau", type: "User", html_url: "https://github.com/Nouveau" })));
});

describe("droits GitHub des membres", () => {
  it("un editor ne peut pas appeler saveMemberGithubAction ; un owner oui", async () => {
    await expect(saveMemberGithubAction({}, fd({ userId: "other", github: "nouveau" }))).rejects.toBe(FORBIDDEN);
    expect((await get("other")).githubUsername).toBe("autre");
    role = "owner";
    const res = await saveMemberGithubAction({}, fd({ userId: "other", github: "https://github.com/nouveau" }));
    expect(res.ok).toBe(true);
    expect((await get("other")).githubUsername).toBe("Nouveau");
    expect((await saveMemberGithubAction({}, fd({ userId: "other", github: "a--b" }))).error).toBeTruthy();
    expect((await saveMemberGithubAction({}, fd({ userId: "other", github: "" }))).ok).toBe(true);
    expect((await get("other")).githubUsername).toBeNull();
  });

  it("setMyGithubPublicAction n'agit que sur la session, même si le formulaire désigne un autre compte", async () => {
    const res = await setMyGithubPublicAction({}, fd({ githubPublic: "on", id: "other", userId: "other" }));
    expect(res.ok).toBe(true);
    expect((await get("me")).githubPublic).toBe(true);
    expect((await get("other")).githubPublic).toBe(false);
    await setMyGithubPublicAction({}, fd({}));
    expect((await get("me")).githubPublic).toBe(false);
  });

  it("refuse l'accord sans profil vérifié", async () => {
    await db.update(users).set({ githubUsername: null, githubVerifiedAt: null }).where(eq(users.id, "me"));
    const res = await setMyGithubPublicAction({}, fd({ githubPublic: "on" }));
    expect(res.error).toBeTruthy();
    expect((await get("me")).githubPublic).toBe(false);
  });
});
