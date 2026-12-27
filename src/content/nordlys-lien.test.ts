// @vitest-environment node
// drizzle/0021_nordlys_chez_nous.sql : en production, la carte NORDLYS (créée dans l'admin) mène à notre page.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { games } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { createTestDb } from "@/db/test-db";

const SQL = readFileSync("drizzle/0021_nordlys_chez_nous.sql", "utf8");
const CHEZ_NOUS = "https://kalyos.unicorn-geological.ts.net/nordlys";
let db: Awaited<ReturnType<typeof createTestDb>>;
const list = () => db.select().from(games).orderBy(asc(games.sortOrder));
const lien = async () => (await db.select().from(games).where(eq(games.slug, "nordlys")))[0]?.externalUrl;
const carte = async (externalUrl: string | null) => {
  await db.delete(games).where(eq(games.slug, "nordlys"));
  await db.insert(games).values({ id: randomUUID(), slug: "nordlys", name: "NORDLYS", pitch: "p", status: "en-cours", genre: "g", accentColor: "#ff5a1c", externalUrl, published: true, sortOrder: 99, updatedAt: new Date(0) });
};

beforeEach(async () => {
  db = await createTestDb();
  await seedContent(db);
});

describe("migration 0021 : lien de NORDLYS", () => {
  it("la page d'Akan, avec ou sans barre finale, devient la nôtre ; rien d'autre ne change", async () => {
    for (const url of ["https://axolot691.github.io/nordlys-jeu/", "https://axolot691.github.io/nordlys-jeu"]) {
      await carte(url);
      const before = await list();
      await db.run(SQL);
      expect(await lien()).toBe(CHEZ_NOUS);
      const strip = (rows: typeof before) => rows.map((g) => (g.slug === "nordlys" ? { ...g, externalUrl: null, updatedAt: null } : g));
      expect(strip(await list())).toEqual(strip(before));
    }
  });

  it("un autre lien choisi dans l'admin, un lien vide ou une carte absente restent tels quels", async () => {
    for (const url of ["https://exemple.test/nordlys", null]) {
      await carte(url);
      await db.run(SQL);
      expect(await lien()).toBe(url);
    }
    await db.delete(games).where(eq(games.slug, "nordlys"));
    const before = await list();
    await db.run(SQL);
    expect(await list()).toEqual(before);
  });
});
