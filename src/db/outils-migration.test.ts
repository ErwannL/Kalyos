// @vitest-environment node
// drizzle/0025_outils.sql sur une base de production déjà remplie : « Outils » prend la place de Lumiraw et le reçoit, sans toucher
// aux textes de sa carte, aux autres jeux, ni à ce qui a été fait dans l'admin entre-temps.
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { publicGameTree, saveFolder } from "@/lib/content/folders";
import { listAllGames } from "@/lib/content/games";
import { flattenGames } from "@/lib/content/tree";
import { gameFolders, games } from "./schema";
import { seedContent } from "./seed";
import { createTestDb } from "./test-db";

const STEPS = readFileSync("drizzle/0025_outils.sql", "utf8").split("--> statement-breakpoint");
let db: Awaited<ReturnType<typeof createTestDb>>;

const apply = async () => {
  for (const sql of STEPS) await db.run(sql);
};
const home = async () =>
  (await publicGameTree(db)).map((i) => (i.kind === "game" ? i.game.slug : `${i.name}(${flattenGames(i.items).map((g) => g.slug).join(", ")})`));
const lumiraw = async () => (await db.select().from(games).where(eq(games.slug, "lumiraw")))[0]!;
const REST = ["Jeux de voitures(ghostline, nordlys)", "deep-sweep", "octorail", "Jeux de tir(tuer-hier, ricochet)"];

/** La production d'avant : Lumiraw à l'accueil, pas de dossier « Outils ». */
beforeEach(async () => {
  db = await createTestDb();
  await seedContent(db);
  await db.update(games).set({ folderId: null }).where(eq(games.slug, "lumiraw"));
  await db.delete(gameFolders).where(eq(gameFolders.slug, "outils"));
});

describe("migration 0025 : outils", () => {
  it("l'accueil garde 6 éléments dans le même ordre, et seul le rangement de Lumiraw change", async () => {
    expect(await home()).toEqual(["ascendrya", "lumiraw", ...REST]);
    const before = await listAllGames(db);
    await apply();
    expect(await home()).toEqual(["ascendrya", "Outils(lumiraw)", ...REST]);
    const folderId = (await lumiraw()).folderId;
    expect(folderId).not.toBeNull();
    const after = await listAllGames(db);
    expect(after.map((g) => (g.slug === "lumiraw" ? { ...g, folderId: null } : g))).toEqual(before);
  });

  it("un dossier « Outils » déjà créé dans l'admin est repris, et la rejouer ne change plus rien", async () => {
    await saveFolder(db, { id: null, name: "Outils", parentId: null, gameId: null });
    const created = await db.select().from(gameFolders);
    await apply();
    const folders = await db.select().from(gameFolders);
    expect(folders).toEqual(created);
    expect(folders.map((f) => f.slug).sort()).toEqual(["jeux-de-tir", "jeux-de-voitures", "outils"]);
    expect((await lumiraw()).folderId).toBe(folders.find((f) => f.slug === "outils")!.id);
    const before = [folders, await listAllGames(db)];
    await apply();
    expect([await db.select().from(gameFolders), await listAllGames(db)]).toEqual(before);
  });

  it("Lumiraw déjà rangé ailleurs dans l'admin ne bouge pas, et aucun dossier vide n'est créé", async () => {
    const [other] = await db.select().from(gameFolders).where(eq(gameFolders.slug, "jeux-de-tir"));
    await db.update(games).set({ folderId: other!.id }).where(eq(games.slug, "lumiraw"));
    await apply();
    expect((await lumiraw()).folderId).toBe(other!.id);
    expect(await db.select().from(gameFolders).where(eq(gameFolders.slug, "outils"))).toEqual([]);
  });

  it("base vide : rien n'est créé, sans erreur", async () => {
    await db.delete(games);
    await db.delete(gameFolders);
    await apply();
    expect(await db.select().from(gameFolders)).toEqual([]);
  });
});
