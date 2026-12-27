// @vitest-environment node
// La carte NORDLYS arrive en production par drizzle/0021_nordlys.sql (le seed n'y est pas relancé) : ce test vérifie qu'elle
// donne la même carte que src/content/games.ts, sans toucher aux autres.
import { readFileSync } from "node:fs";
import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { games } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { createTestDb } from "@/db/test-db";
import { GAMES } from "./games";

const SQL = readFileSync("drizzle/0021_nordlys.sql", "utf8");
let db: Awaited<ReturnType<typeof createTestDb>>;
const list = () => db.select().from(games).orderBy(asc(games.sortOrder));

beforeEach(async () => {
  db = await createTestDb();
});

describe("migration 0021 : carte NORDLYS", () => {
  it("ajoute NORDLYS à la fin, avec les textes du catalogue, sans toucher aux autres cartes", async () => {
    await seedContent(db);
    await db.delete(games).where(eq(games.slug, "nordlys")); // base de production d'avant
    const before = await list();
    await db.run(SQL);
    const after = await list();
    expect(after.slice(0, -1)).toEqual(before);
    const ref = GAMES.find((g) => g.slug === "nordlys")!;
    expect(after.at(-1)).toMatchObject({
      slug: "nordlys",
      name: ref.nom,
      pitch: ref.pitch,
      description: ref.pitch,
      status: ref.statut,
      genre: ref.genre,
      accentColor: ref.couleur,
      externalUrl: ref.lien,
      placeholder: false,
      published: true,
      githubLinkPublic: false,
      sortOrder: before.at(-1)!.sortOrder + 1,
    });
    expect(after.at(-1)!.id).toMatch(/^[0-9a-f]{32}$/);
    expect(Math.abs(after.at(-1)!.updatedAt.getTime() - Date.now())).toBeLessThan(60_000);
  });

  it("base vide : rien n'est ajouté, le seed garde l'ordre du catalogue", async () => {
    await db.run(SQL);
    expect(await list()).toEqual([]);
    await seedContent(db);
    expect((await list()).map((g) => g.slug)).toEqual(GAMES.map((g) => g.slug));
  });

  it("carte déjà posée depuis l'admin : intacte", async () => {
    await seedContent(db);
    await db.update(games).set({ pitch: "Texte modifié", published: false }).where(eq(games.slug, "nordlys"));
    const before = await list();
    await db.run(SQL);
    expect(await list()).toEqual(before);
  });
});
