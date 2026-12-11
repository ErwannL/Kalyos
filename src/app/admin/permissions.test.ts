// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { auditLog, crashGroups, games, pages, subscriptions, users, type Role } from "@/db/schema";
import { saveGame } from "@/lib/content/games";
import { savePage } from "@/lib/content/pages";
import { gameSchema, pageSchema } from "@/lib/content/validation";
import { canDelete } from "@/lib/auth/permissions";

// Les gardes réelles lisent le cookie de session ; on les remplace par un utilisateur de rôle choisi,
// avec la même sémantique que guards.ts (requireRole lève si le rôle ne correspond pas).
let role: Role = "editor";
const FORBIDDEN = new Error("FORBIDDEN");
vi.mock("@/lib/auth/guards", () => ({
  requireUser: async () => ({ id: "u", name: "Testeur", role }),
  requireRole: async (r: Role) => {
    if (role !== r) throw FORBIDDEN;
    return { id: "u", name: "Testeur", role };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
let db: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));

const { deleteGameAction, togglePublishedAction } = await import("./jeux/actions");
const { deletePageAction } = await import("./pages/actions");
const { deleteCrashGroupAction } = await import("./crashs/actions");
const { deleteSubscriptionAction } = await import("./abonnements/actions");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

beforeEach(async () => {
  db = await createTestDb();
  role = "editor";
});

describe("permissions de suppression", () => {
  it("canDelete : owner uniquement", () => {
    expect(canDelete("owner")).toBe(true);
    expect(canDelete("editor")).toBe(false);
  });

  it("un editor peut éditer/publier mais pas supprimer un jeu", async () => {
    const { game } = await saveGame(
      db,
      gameSchema.parse({ slug: "a", name: "A", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233" }),
    );
    await togglePublishedAction(fd({ id: game.id, published: "true" }));
    expect((await db.select().from(games))[0]?.published).toBe(true);
    await expect(deleteGameAction(fd({ id: game.id }))).rejects.toBe(FORBIDDEN);
    expect(await db.select().from(games)).toHaveLength(1);
    role = "owner";
    await deleteGameAction(fd({ id: game.id }));
    expect(await db.select().from(games)).toHaveLength(0);
  });

  it("un editor ne peut pas supprimer une page, un owner oui", async () => {
    const { page } = await savePage(db, pageSchema.parse({ slug: "p", title: "P" }));
    await expect(deletePageAction(fd({ id: page.id }))).rejects.toBe(FORBIDDEN);
    expect(await db.select().from(pages)).toHaveLength(1);
    role = "owner";
    await deletePageAction(fd({ id: page.id }));
    expect(await db.select().from(pages)).toHaveLength(0);
  });

  it("un editor ne peut pas supprimer une inscription, un owner oui", async () => {
    const now = new Date();
    await db.insert(subscriptions).values({ id: "s1", email: "a@x.fr", gameId: null, consentTextVersion: "v", consentAt: now, confirmTokenHash: "c", unsubscribeTokenHash: "u", source: "accueil", createdAt: now });
    await expect(deleteSubscriptionAction(fd({ id: "s1" }))).rejects.toBe(FORBIDDEN);
    expect(await db.select().from(subscriptions)).toHaveLength(1);
    role = "owner";
    await deleteSubscriptionAction(fd({ id: "s1" }));
    expect(await db.select().from(subscriptions)).toHaveLength(0);
  });

  it("un editor ne peut pas supprimer un groupe de crashs, un owner oui (avec entrée d'audit)", async () => {
    const now = new Date();
    await db.insert(users).values({ id: "u", email: "o@x.fr", name: "O", passwordHash: "x", role: "owner", createdAt: now });
    await db.insert(games).values({ id: "gc", slug: "gc", name: "G", pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: now });
    await db.insert(crashGroups).values({ id: "cg1", gameId: "gc", signature: "s", title: "t", crashType: "c", firstSeenAt: now, lastSeenAt: now, count: 1 });
    await expect(deleteCrashGroupAction(fd({ id: "cg1" }))).rejects.toBe(FORBIDDEN);
    expect(await db.select().from(crashGroups)).toHaveLength(1);
    role = "owner";
    await deleteCrashGroupAction(fd({ id: "cg1" }));
    expect(await db.select().from(crashGroups)).toHaveLength(0);
    expect((await db.select().from(auditLog)).map((a) => a.action)).toEqual(["delete_crash_group"]);
  });
});
