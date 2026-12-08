// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { games, pages } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { SlugTakenError } from "./errors";
import { deleteGame, getPublishedGame, listAllGames, listPublishedGames, moveGame, saveGame, setGamePublished } from "./games";
import { deletePage, getPublishedPage, listPublishedPageSlugs, savePage } from "./pages";
import { firstParagraph } from "./public";
import { gameSchema, pageSchema } from "./validation";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

const newGame = (slug: string, extra: Record<string, unknown> = {}) =>
  gameSchema.parse({
    slug, name: slug.toUpperCase(), pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", published: "on", ...extra,
  });

describe("seed", () => {
  it("insère 6 jeux publiés (5 provisoires) et 3 pages, et est idempotent", async () => {
    expect(await seedContent(db)).toEqual({ games: 6, pages: 3 });
    expect(await seedContent(db)).toEqual({ games: 0, pages: 0 });
    const all = await listAllGames(db);
    expect(all.map((g) => g.slug)).toEqual(["ascendrya", "projet-2", "projet-3", "projet-4", "projet-5", "projet-6"]);
    expect(all.every((g) => g.published)).toBe(true);
    expect(all.filter((g) => g.placeholder)).toHaveLength(5);
    expect(all[0]?.externalUrl).toBe("https://ascendrya.com");
    expect(await listPublishedPageSlugs(db)).toEqual(expect.arrayContaining(["studio", "mentions-legales", "confidentialite"]));
  });

  it("ne réécrit pas une page déjà modifiée", async () => {
    await seedContent(db);
    const studio = (await getPublishedPage(db, "studio"))!;
    await savePage(db, pageSchema.parse({ id: studio.id, slug: "studio", title: "Nouveau", body: "x", published: "on" }));
    await seedContent(db);
    expect((await getPublishedPage(db, "studio"))?.title).toBe("Nouveau");
  });
});

describe("couche content : jeux", () => {
  it("ne renvoie que les jeux publiés, triés par sort_order", async () => {
    await saveGame(db, newGame("a"));
    await saveGame(db, newGame("b", { published: null }));
    await saveGame(db, newGame("c"));
    expect((await listPublishedGames(db)).map((g) => g.slug)).toEqual(["a", "c"]);
    expect(await getPublishedGame(db, "b")).toBeNull();
    const b = (await listAllGames(db)).find((g) => g.slug === "b")!;
    await setGamePublished(db, b.id, true);
    expect(await getPublishedGame(db, "b")).not.toBeNull();
  });

  it("réordonne en échangeant avec le voisin, sans effet aux extrémités", async () => {
    for (const s of ["a", "b", "c"]) await saveGame(db, newGame(s));
    const [a, , c] = await listAllGames(db);
    await moveGame(db, c!.id, "up");
    expect((await listAllGames(db)).map((g) => g.slug)).toEqual(["a", "c", "b"]);
    await moveGame(db, a!.id, "up");
    await moveGame(db, c!.id, "down");
    expect((await listAllGames(db)).map((g) => g.slug)).toEqual(["a", "b", "c"]);
  });

  it("refuse un slug déjà pris (création et édition) et met à jour avec l'ancien slug", async () => {
    const { game } = await saveGame(db, newGame("a"));
    await saveGame(db, newGame("b"));
    await expect(saveGame(db, newGame("a"))).rejects.toThrow(SlugTakenError);
    await expect(saveGame(db, newGame("b", { id: game.id }))).rejects.toThrow(SlugTakenError);
    const res = await saveGame(db, newGame("a2", { id: game.id }));
    expect(res.previousSlug).toBe("a");
    expect(res.game.slug).toBe("a2");
  });

  it("supprime un jeu", async () => {
    const { game } = await saveGame(db, newGame("a"));
    await deleteGame(db, game.id);
    expect(await db.select().from(games)).toHaveLength(0);
    await expect(deleteGame(db, game.id)).rejects.toThrow(/introuvable/);
  });
});

describe("couche content : pages", () => {
  it("masque les brouillons et supprime", async () => {
    const { page } = await savePage(db, pageSchema.parse({ slug: "p", title: "P", body: "x" }));
    expect(await getPublishedPage(db, "p")).toBeNull();
    await savePage(db, pageSchema.parse({ id: page.id, slug: "p", title: "P", body: "x", published: "on" }));
    expect((await getPublishedPage(db, "p"))?.title).toBe("P");
    await deletePage(db, page.id);
    expect(await db.select().from(pages)).toHaveLength(0);
  });
});

describe("firstParagraph", () => {
  it("renvoie le premier paragraphe", () => {
    expect(firstParagraph("Un.\n\n## T\n\nDeux.")).toBe("Un.");
    expect(firstParagraph("")).toBe("");
  });
});
