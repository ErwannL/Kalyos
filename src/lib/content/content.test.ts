// @vitest-environment node
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { gameFolders, games, pages } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { SEED_PAGES } from "@/content/seed-pages";
import { SlugTakenError } from "./errors";
import { listFolders, publicGameTree } from "./folders";
import { deleteGame, getPublishedGame, listAllGames, listPublishedGames, moveGame, saveGame, setGamePublished } from "./games";
import { deletePage, getPublishedPage, listPublishedPageSlugs, savePage } from "./pages";
import { firstParagraph } from "./public";
import { flattenGames } from "./tree";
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
  it("insère 8 jeux publiés (Ricochet seul provisoire) et 3 pages, et est idempotent", async () => {
    expect(await seedContent(db)).toEqual({ games: 8, pages: 3 });
    expect(await seedContent(db)).toEqual({ games: 0, pages: 0 });
    const all = await listAllGames(db);
    expect(all.map((g) => g.slug)).toEqual(["ascendrya", "lumiraw", "ghostline", "nordlys", "deep-sweep", "octorail", "tuer-hier", "ricochet"]);
    expect(all.every((g) => g.published)).toBe(true);
    expect(all.filter((g) => g.placeholder).map((g) => g.slug)).toEqual(["ricochet"]);
    expect(all[0]?.externalUrl).toBe("https://ascendrya.com");
    expect(await listPublishedPageSlugs(db)).toEqual(expect.arrayContaining(["studio", "mentions-legales", "confidentialite"]));
  });

  it("crée chaque dossier à la place de son premier jeu : l'accueil montre 3 jeux et 3 dossiers", async () => {
    await seedContent(db);
    const tree = await publicGameTree(db);
    expect(tree.map((i) => (i.kind === "game" ? i.game.slug : i.name))).toEqual(["ascendrya", "Outils", "Jeux de voitures", "deep-sweep", "octorail", "Jeux de tir"]);
    expect(tree.flatMap((i) => (i.kind === "folder" ? [flattenGames(i.items).map((g) => g.slug)] : []))).toEqual([["lumiraw"], ["ghostline", "nordlys"], ["tuer-hier", "ricochet"]]);
    const folders = await listFolders(db);
    await seedContent(db);
    expect(await listFolders(db)).toEqual(folders);
  });

  it("relancé, ne touche ni un jeu ni un dossier existant, et ne recrée pas un dossier supprimé", async () => {
    await seedContent(db);
    await db.update(gameFolders).set({ name: "Courses" });
    await db.update(games).set({ folderId: null }).where(eq(games.slug, "nordlys"));
    const before = [await listFolders(db), await listAllGames(db)];
    await seedContent(db);
    expect([await listFolders(db), await listAllGames(db)]).toEqual(before);
    await db.update(games).set({ folderId: null });
    await db.delete(gameFolders);
    await seedContent(db);
    expect(await listFolders(db)).toEqual([]);
  });

  it("ne réécrit pas une page déjà modifiée", async () => {
    await seedContent(db);
    const studio = (await getPublishedPage(db, "studio"))!;
    await savePage(db, pageSchema.parse({ id: studio.id, slug: "studio", title: "Nouveau", body: "x", published: "on" }));
    await seedContent(db);
    expect((await getPublishedPage(db, "studio"))?.title).toBe("Nouveau");
  });

  it("met à jour les pages jamais éditées qui portent encore « Ti Pierre » (renommé « Pierre »)", async () => {
    await seedContent(db);
    for (const page of SEED_PAGES) {
      expect(page.body, page.slug).not.toContain("Ti Pierre");
      expect(page.body, page.slug).toContain("Erwann, Pierre et Akan");
      // Dernier ancien texte portant encore « Ti Pierre » (des versions plus récentes peuvent suivre, ex. confidentialité).
      const legacy = page.previousBodies?.findLast((b) => b.includes("Ti Pierre"));
      expect(legacy, page.slug).toContain("Ti Pierre");
      await db.update(pages).set({ body: legacy! }).where(eq(pages.slug, page.slug));
    }
    await seedContent(db);
    for (const page of SEED_PAGES) expect((await getPublishedPage(db, page.slug))?.body, page.slug).toBe(page.body);
  });
});

describe("seed /confidentialite : compte unique", () => {
  it("dit qu'un compte couvre tous les jeux (dont Ascendrya) et que la suppression efface les données de jeu", async () => {
    const conf = SEED_PAGES.find((p) => p.slug === "confidentialite")!;
    expect(conf.body).toContain("Un seul compte Kalyos couvre tous les jeux du studio, dont Ascendrya");
    expect(conf.body).toContain("supprime aussi vos abonnements et vos données de jeu");
    // Le texte d'avant le compte unique est reconnu : une page jamais éditée est mise à jour par le seed.
    const previous = conf.previousBodies!.findLast((b) => !b.includes("dont Ascendrya"))!;
    await seedContent(db);
    await db.update(pages).set({ body: previous }).where(eq(pages.slug, "confidentialite"));
    await seedContent(db);
    expect((await getPublishedPage(db, "confidentialite"))?.body).toBe(conf.body);
  });
});

describe("migration 0020 : pas encore d'adresse de contact", () => {
  const migration = readFileSync("drizzle/0020_contact_absent.sql", "utf8").split("--> statement-breakpoint");
  const body = async (slug: string) => (await getPublishedPage(db, slug))?.body;

  it("amène les pages en ligne au texte du seed, sans texte à compléter pour l'adresse", async () => {
    await seedContent(db);
    for (const slug of ["confidentialite", "mentions-legales"]) {
      const page = SEED_PAGES.find((p) => p.slug === slug)!;
      await db.update(pages).set({ body: page.previousBodies!.at(-1)! }).where(eq(pages.slug, slug));
    }
    for (const sql of migration) await db.$client.execute(sql);
    for (const slug of ["confidentialite", "mentions-legales"]) expect(await body(slug)).toBe(SEED_PAGES.find((p) => p.slug === slug)!.body);
    expect(await body("confidentialite")).not.toContain("compléter");
  });

  it("ne touche pas une page qui a déjà une adresse", async () => {
    await seedContent(db);
    const text = "Pour les exercer, écrivez-nous : bonjour@exemple.fr.";
    await db.update(pages).set({ body: text }).where(eq(pages.slug, "confidentialite"));
    for (const sql of migration) await db.$client.execute(sql);
    expect(await body("confidentialite")).toBe(text);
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
