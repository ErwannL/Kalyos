// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
let current: { id: string; name: string; role: "owner" | "editor"; locale: "fr" | "en" } | null = null;
const REDIRECT = new Error("REDIRECT");
vi.mock("@/lib/auth/guards", () => ({
  LOGIN_PATH: "/admin/connexion",
  requireUser: async () => {
    if (!current) throw REDIRECT;
    return current;
  },
  requireRole: async () => {
    if (!current) throw REDIRECT;
    return current;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, delete: () => undefined }) }));
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));

const { setLocaleAction } = await import("./actions");

const fd = (locale: string) => {
  const f = new FormData();
  f.set("locale", locale);
  return f;
};

beforeEach(async () => {
  db = await createTestDb();
  const now = new Date();
  await db.insert(users).values([
    { id: "a", email: "a@x.fr", name: "A", passwordHash: "x", role: "editor", createdAt: now },
    { id: "b", email: "b@x.fr", name: "B", passwordHash: "x", role: "owner", createdAt: now },
  ]);
  current = { id: "a", name: "Alice", role: "editor", locale: "fr" };
});

const localeOf = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]?.locale;

describe("setLocaleAction (préférence de langue de l'admin)", () => {
  it("un staff (même éditeur) change sa propre langue, sans toucher aux autres comptes", async () => {
    expect(await setLocaleAction({}, fd("en"))).toEqual({ ok: true });
    expect(await localeOf("a")).toBe("en");
    expect(await localeOf("b")).toBe("fr");
  });

  it("refuse une langue invalide avec un message dans la langue de l'utilisateur", async () => {
    expect(await setLocaleAction({}, fd("de"))).toEqual({ error: "Langue invalide." });
    current = { id: "a", name: "Alice", role: "editor", locale: "en" };
    expect(await setLocaleAction({}, fd("de"))).toEqual({ error: "Invalid language." });
    expect(await localeOf("a")).toBe("fr");
  });

  it("sans session, l'action est refusée avant toute écriture", async () => {
    current = null;
    await expect(setLocaleAction({}, fd("en"))).rejects.toBe(REDIRECT);
    expect(await localeOf("a")).toBe("fr");
  });
});
