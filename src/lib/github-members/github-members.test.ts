// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { githubApiBase } from "@/lib/github/api-base";
import { githubUsernameSchema } from "./schema";
import { GithubProfileError, verifyGithubProfile } from "./verify";
import { listPublicGithubMembers, setMemberGithub, setOwnGithubPublic } from "./store";

describe("githubApiBase", () => {
  it("défaut, slash final retiré, protocole refusé", () => {
    expect(githubApiBase({})).toBe("https://api.github.com");
    expect(githubApiBase({ GITHUB_API_URL: "http://localhost:3198/" })).toBe("http://localhost:3198");
    expect(githubApiBase({ GITHUB_API_URL: "file:///etc/passwd" })).toBe("https://api.github.com");
    expect(githubApiBase({ GITHUB_API_URL: "pas une url" })).toBe("https://api.github.com");
  });
});

describe("githubUsernameSchema", () => {
  it.each([
    ["octocat", "octocat"],
    ["  ErwannL  ", "ErwannL"],
    ["@octocat", "octocat"],
    ["https://github.com/ErwannL", "ErwannL"],
    ["https://github.com/ErwannL/", "ErwannL"],
    ["http://www.github.com/a-b", "a-b"],
    ["a", "a"],
    ["a".repeat(39), "a".repeat(39)],
    ["", null],
    ["   ", null],
  ])("accepte %j", (input, out) => {
    expect(githubUsernameSchema.parse(input)).toBe(out);
  });
  it.each(["-abc", "abc-", "a--b", "a_b", "a b", "a".repeat(40), "https://github.com/a/b", "https://gitlab.com/a", "@", "é"])("refuse %j", (input) => {
    expect(githubUsernameSchema.safeParse(input).success).toBe(false);
  });
});

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, ...init });
const user = { login: "ErwannL", type: "User", html_url: "https://github.com/ErwannL" };

describe("verifyGithubProfile", () => {
  it("User : login canonique et URL appelée", async () => {
    let url = "";
    const res = await verifyGithubProfile("erwannl", {
      apiUrl: "http://x.test/",
      token: null,
      fetch: async (u) => {
        url = u;
        return json(user);
      },
    });
    expect(url).toBe("http://x.test/users/erwannl");
    expect(res).toEqual({ login: "ErwannL", htmlUrl: "https://github.com/ErwannL" });
  });
  const code = async (f: () => Promise<Response>) => {
    try {
      await verifyGithubProfile("x", { fetch: f, token: null, apiUrl: "http://x.test" });
    } catch (e) {
      return e instanceof GithubProfileError ? e.code : "autre";
    }
    return "ok";
  };
  it("Organization, 404, limite, réseau, JSON inattendu", async () => {
    expect(await code(async () => json({ ...user, type: "Organization" }))).toBe("not_a_user");
    expect(await code(async () => new Response("{}", { status: 404 }))).toBe("not_found");
    expect(await code(async () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }))).toBe("rate_limited");
    expect(await code(async () => new Response("{}", { status: 429 }))).toBe("rate_limited");
    expect(await code(async () => new Response("{}", { status: 403 }))).toBe("unavailable");
    expect(await code(async () => new Response("{}", { status: 500 }))).toBe("unavailable");
    expect(await code(async () => Promise.reject(new Error("réseau")))).toBe("unavailable");
    expect(await code(async () => json({ nope: 1 }))).toBe("invalid_response");
    expect(await code(async () => new Response("pas du json", { status: 200 }))).toBe("invalid_response");
  });
});

let db: Awaited<ReturnType<typeof createTestDb>>;
const add = async (id: string, name: string, t: number) =>
  db.insert(users).values({ id, email: `${id}@secret.test`, name, passwordHash: "x", role: "editor", createdAt: new Date(t) });
const get = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]!;

beforeEach(async () => {
  db = await createTestDb();
});

describe("store des profils GitHub des membres", () => {
  it("changement de login : l'accord repasse à faux ; même login (autre casse) : conservé", async () => {
    await add("a", "A", 1);
    await setMemberGithub(db, "a", { login: "ErwannL", verifiedAt: new Date() });
    await setOwnGithubPublic(db, "a", true);
    await setMemberGithub(db, "a", { login: "erwannl", verifiedAt: new Date() });
    expect((await get("a")).githubPublic).toBe(true);
    await setMemberGithub(db, "a", { login: "octocat", verifiedAt: new Date() });
    expect((await get("a")).githubPublic).toBe(false);
    await setOwnGithubPublic(db, "a", true);
    await setMemberGithub(db, "a", null);
    const row = await get("a");
    expect([row.githubUsername, row.githubVerifiedAt, row.githubPublic]).toEqual([null, null, false]);
  });

  it("pas d'accord sans login vérifié", async () => {
    await add("a", "A", 1);
    await expect(setOwnGithubPublic(db, "a", true)).rejects.toThrow();
    await setOwnGithubPublic(db, "a", false);
    expect((await get("a")).githubPublic).toBe(false);
  });

  it("listPublicGithubMembers filtre, trie par création et n'expose pas l'e-mail", async () => {
    await add("c", "Charlie", 3);
    await add("a", "Alice", 1);
    await add("b", "Bob", 2);
    await add("d", "Dan", 4);
    for (const id of ["a", "b", "c"]) await setMemberGithub(db, id, { login: `login-${id}`, verifiedAt: new Date() });
    await setOwnGithubPublic(db, "a", true);
    await setOwnGithubPublic(db, "c", true);
    // Dan : accord forcé sans login vérifié (donnée incohérente) -> exclu.
    await db.update(users).set({ githubPublic: true }).where(eq(users.id, "d"));
    const list = await listPublicGithubMembers(db);
    expect(list).toEqual([
      { name: "Alice", githubUsername: "login-a" },
      { name: "Charlie", githubUsername: "login-c" },
    ]);
    expect(JSON.stringify(list)).not.toContain("secret.test");
    // Login sans date de vérification : exclu.
    await db.update(users).set({ githubVerifiedAt: null }).where(eq(users.id, "a"));
    expect(await listPublicGithubMembers(db)).toHaveLength(1);
  });
});
