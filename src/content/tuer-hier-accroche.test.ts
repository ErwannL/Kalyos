// @vitest-environment node
// drizzle/0023_tuer_hier_telephone.sql : en production, l'accroche de Tuer Hier dit aussi « téléphone », comme src/content/games.ts.
import { readFileSync } from "node:fs";
import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { games } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { createTestDb } from "@/db/test-db";
import { GAMES } from "./games";

const SQL = readFileSync("drizzle/0023_tuer_hier_telephone.sql", "utf8");
const NOUVEAU = GAMES.find((g) => g.slug === "tuer-hier")!.pitch;
const ANCIEN = "Tuez la cible. Remontez le temps. Battez celui que vous étiez hier. Seul ou jusqu'à huit, sur ordinateur.";
let db: Awaited<ReturnType<typeof createTestDb>>;
const list = () => db.select().from(games).orderBy(asc(games.sortOrder));
const textes = (pitch: string, description: string) =>
  db.update(games).set({ pitch, description, updatedAt: new Date(0) }).where(eq(games.slug, "tuer-hier"));

beforeEach(async () => {
  db = await createTestDb();
  await seedContent(db);
});

describe("migration 0023 : accroche de Tuer Hier", () => {
  it("l'ancien texte devient celui du catalogue, sur ce jeu seulement", async () => {
    await textes(ANCIEN, ANCIEN);
    const before = await list();
    await db.run(SQL);
    const after = await list();
    expect(after.map((g) => (g.slug === "tuer-hier" ? { ...g, updatedAt: null } : g))).toEqual(
      before.map((g) => (g.slug === "tuer-hier" ? { ...g, pitch: NOUVEAU, description: NOUVEAU, updatedAt: null } : g)),
    );
  });

  it("un texte réécrit dans l'admin reste tel quel, et la rejouer ne change plus rien", async () => {
    for (const texte of ["Un autre texte, sur ordinateur et ailleurs.", NOUVEAU]) {
      await textes(texte, texte);
      const before = await list();
      await db.run(SQL);
      expect(await list()).toEqual(before);
    }
  });
});
