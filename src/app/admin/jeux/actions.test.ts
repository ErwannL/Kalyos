// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import type { Role } from "@/db/schema";
import { listFolders, saveFolder } from "@/lib/content/folders";
import { listAllGames, saveGame } from "@/lib/content/games";
import { folderSchema, gameSchema } from "@/lib/content/validation";
import type { Lang } from "@/i18n/config";

let role: Role = "editor";
let locale: Lang = "fr";
const FORBIDDEN = new Error("FORBIDDEN");
vi.mock("@/lib/auth/guards", () => ({
  requireUser: async () => ({ id: "u", role, locale }),
  requireRole: async (r: Role) => {
    if (role !== r) throw FORBIDDEN;
    return { id: "u", role, locale };
  },
}));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
let db: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));

const { deleteFolderAction, saveFolderAction, saveGameAction, togglePublishedAction } = await import("./actions");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const values = (slug: string, extra: Record<string, string> = {}) => ({
  slug, name: slug, pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", ...extra,
});
const make = async (slug: string, extra: Record<string, string> = {}) => (await saveGame(db, gameSchema.parse(values(slug, extra)))).game;

beforeEach(async () => {
  db = await createTestDb();
  role = "editor";
  locale = "fr";
  revalidatePath.mockClear();
});

describe("refus d'un niveau plein", () => {
  const fill = async (extra: Record<string, string> = {}) => {
    for (let i = 0; i < 6; i++) await make(`g${i}`, { published: "on", ...extra });
  };

  it("« Publier » et le formulaire le disent en clair, dans la langue de l'admin", async () => {
    await fill();
    const draft = await make("brouillon");
    const full = "L'accueil a déjà 6 éléments. Créez un dossier pour faire de la place.";
    expect(await togglePublishedAction({}, fd({ id: draft.id, published: "true" }))).toEqual({ error: full });
    expect((await saveGameAction({}, fd(values("x", { published: "on" })))).error).toBe(full);
    locale = "en";
    expect(await togglePublishedAction({}, fd({ id: draft.id, published: "true" }))).toEqual({ error: "The home page already has 6 items. Create a folder to make room." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("nomme le dossier", async () => {
    const f = await saveFolder(db, folderSchema.parse({ name: "Voitures" }));
    await fill({ folderId: f.id });
    const res = await saveGameAction({}, fd(values("x", { published: "on", folderId: f.id })));
    expect(res.error).toBe("Le dossier « Voitures » a déjà 6 éléments. Créez un sous-dossier pour faire de la place.");
  });
});

describe("actions des dossiers", () => {
  it("un editor crée et range, puis rafraîchit aussi les fiches et « Tous les jeux »", async () => {
    expect(await saveFolderAction({}, fd({ name: "Voitures" }))).toEqual({});
    expect(await listFolders(db)).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledWith("/jeux", "layout");
    const [f] = await listFolders(db);
    await expect(saveFolderAction({}, fd({ id: f!.id, name: "Courses" }))).rejects.toThrow("REDIRECT /admin/jeux");
    expect((await saveFolderAction({}, fd({ id: f!.id, name: "Courses", parentId: f!.id }))).error).toContain("lui-même");
    expect((await saveFolderAction({}, fd({ name: "" }))).error).toBe("Nom requis.");
    await saveGameAction({}, fd(values("a", { folderId: f!.id }))).catch(() => undefined);
    expect((await listAllGames(db))[0]?.folderId).toBe(f!.id);
  });

  it("supprimer est réservé à l'owner ; un dossier rempli est gardé", async () => {
    const f = await saveFolder(db, folderSchema.parse({ name: "Voitures" }));
    await expect(deleteFolderAction(fd({ id: f.id }))).rejects.toBe(FORBIDDEN);
    role = "owner";
    await make("a", { folderId: f.id });
    await expect(deleteFolderAction(fd({ id: f.id }))).rejects.toThrow("REDIRECT /admin/jeux?refus=dossier");
    expect(await listFolders(db)).toHaveLength(1);
  });
});
