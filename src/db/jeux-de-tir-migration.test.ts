// @vitest-environment node
// drizzle/0024_jeux_de_tir.sql sur une base de production déjà remplie : « Jeux de tir » prend la place de Tuer Hier et reçoit
// Ricochet, sans toucher aux autres jeux ni à ce qui a été fait dans l'admin entre-temps.
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { GAMES } from "@/content/games";
import { publicGameTree, saveFolder } from "@/lib/content/folders";
import { listAllGames } from "@/lib/content/games";
import { flattenGames } from "@/lib/content/tree";
import { gameFolders, games } from "./schema";
import { seedContent } from "./seed";
import { createTestDb } from "./test-db";

const STEPS = readFileSync("drizzle/0024_jeux_de_tir.sql", "utf8").split("--> statement-breakpoint");
let db: Awaited<ReturnType<typeof createTestDb>>;

const apply = async () => {
  for (const sql of STEPS) await db.run(sql);
};
const home = async () =>
  (await publicGameTree(db)).map((i) => (i.kind === "game" ? i.game.slug : `${i.name}(${flattenGames(i.items).map((g) => g.slug).join(", ")})`));
const others = async () => (await listAllGames(db)).filter((g) => g.slug !== "tuer-hier" && g.slug !== "ricochet");

/** La production d'avant : Tuer Hier à l'accueil, ni dossier « Jeux de tir » ni Ricochet. */
beforeEach(async () => {
  db = await createTestDb();
  await seedContent(db);
  await db.delete(games).where(eq(games.slug, "ricochet"));
  await db.update(games).set({ folderId: null }).where(eq(games.slug, "tuer-hier"));
  await db.delete(gameFolders).where(eq(gameFolders.slug, "jeux-de-tir"));
  // « Outils » est venu après (0025).
  await db.update(games).set({ folderId: null }).where(eq(games.slug, "lumiraw"));
  await db.delete(gameFolders).where(eq(gameFolders.slug, "outils"));
});

describe("migration 0024 : jeux de tir", () => {
  it("l'accueil garde 6 éléments, dans le même ordre, et Ricochet a les textes du catalogue", async () => {
    expect(await home()).toEqual(["ascendrya", "lumiraw", "Jeux de voitures(ghostline, nordlys)", "deep-sweep", "octorail", "tuer-hier"]);
    const before = await others();
    await apply();
    expect(await home()).toEqual(["ascendrya", "lumiraw", "Jeux de voitures(ghostline, nordlys)", "deep-sweep", "octorail", "Jeux de tir(tuer-hier, ricochet)"]);
    expect(await others()).toEqual(before);
    const ref = GAMES.find((g) => g.slug === "ricochet")!;
    const [row] = await db.select().from(games).where(eq(games.slug, "ricochet"));
    expect(row).toMatchObject({ name: ref.nom, pitch: ref.pitch, description: "", status: ref.statut, genre: ref.genre, accentColor: ref.couleur, externalUrl: null, placeholder: true, published: true });
    expect(Math.abs(row!.updatedAt.getTime() - Date.now())).toBeLessThan(60_000);
  });

  it("une carte Ricochet déjà créée dans l'admin garde ses textes et entre dans le dossier", async () => {
    await db.insert(games).values({ id: "pierre", slug: "ricochet", name: "RICOCHET", pitch: "Texte de Pierre", status: "sorti", genre: "FPS", accentColor: "#112233", externalUrl: "https://exemple.test/", sortOrder: 50, updatedAt: new Date(0) });
    await apply();
    const rows = await db.select().from(games).where(eq(games.slug, "ricochet"));
    const [folder] = await db.select().from(gameFolders).where(eq(gameFolders.slug, "jeux-de-tir"));
    expect(rows).toEqual([expect.objectContaining({ id: "pierre", name: "RICOCHET", pitch: "Texte de Pierre", published: false, placeholder: false, updatedAt: new Date(0), folderId: folder!.id })]);
  });

  it("un dossier « Jeux de tir » déjà créé dans l'admin est repris, et la rejouer ne change plus rien", async () => {
    await saveFolder(db, { id: null, name: "Jeux de tir", parentId: null, gameId: null });
    await apply();
    expect((await db.select().from(gameFolders)).map((f) => f.slug).sort()).toEqual(["jeux-de-tir", "jeux-de-voitures"]);
    const before = [await db.select().from(gameFolders), await listAllGames(db)];
    await apply();
    expect([await db.select().from(gameFolders), await listAllGames(db)]).toEqual(before);
  });

  it("base vide : rien n'est créé, sans erreur", async () => {
    await db.delete(games);
    await db.delete(gameFolders);
    await apply();
    expect(await db.select().from(games)).toEqual([]);
    expect(await db.select().from(gameFolders)).toEqual([]);
  });
});
