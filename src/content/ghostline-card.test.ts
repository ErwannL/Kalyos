// @vitest-environment node
// deploy/games/ghostline/kalyos-card.mjs pose la carte Ghostline dans la base de production, sans passer par le seed : ce test
// lance le vrai script sur une base migrée et vérifie qu'il donne la même carte que src/content/games.ts.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { games } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { GAMES } from "./games";

const SCRIPT = path.resolve("deploy/games/ghostline/kalyos-card.mjs");
let dir: string;
let file: string;
let db: Db;

const run = () => execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", SCRIPT, file], { encoding: "utf8" });
const list = () => db.select().from(games).orderBy(asc(games.sortOrder));
const card = async () => (await db.select().from(games).where(eq(games.slug, "ghostline")))[0];

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "kalyos-card-"));
  file = path.join(dir, "kalyos.db");
  db = createDb(`file:${file}`);
  await migrate(db, { migrationsFolder: "drizzle" });
  await seedContent(db);
  // Base de production d'avant Ghostline : « Projet 3 » provisoire en troisième place.
  await db
    .update(games)
    .set({ slug: "projet-3", name: "Projet 3", pitch: "Bientôt dévoilé.", description: "", status: "en-cours", genre: "À définir", accentColor: "#7ee0b5", externalUrl: null, placeholder: true })
    .where(eq(games.slug, "ghostline"));
});
afterEach(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("carte Ghostline en production", () => {
  it("remplace « Projet 3 » encore provisoire, à la même place, avec les textes du catalogue", async () => {
    const before = await list();
    expect(run()).toContain("remplace « Projet 3 »");
    const after = await list();
    expect(after.map((g) => g.slug)).toEqual(["ascendrya", "lumiraw", "ghostline", "projet-4", "projet-5", "projet-6"]);
    const ref = GAMES.find((g) => g.slug === "ghostline")!;
    expect(after[2]).toMatchObject({
      id: before[2]!.id,
      name: ref.nom,
      pitch: ref.pitch,
      description: ref.pitch,
      status: ref.statut,
      genre: ref.genre,
      accentColor: ref.couleur,
      externalUrl: ref.lien,
      placeholder: false,
      published: true,
      sortOrder: before[2]!.sortOrder,
    });
    expect(Math.abs(after[2]!.updatedAt.getTime() - Date.now())).toBeLessThan(60_000);
    // Les autres jeux n'ont pas bougé.
    expect(after.filter((g) => g.slug !== "ghostline")).toEqual(before.filter((g) => g.slug !== "projet-3"));
  });

  it("garde un « Projet 3 » déjà modifié dans l'admin et ajoute Ghostline à la fin", async () => {
    await db.update(games).set({ name: "Underguild", placeholder: false }).where(eq(games.slug, "projet-3"));
    expect(run()).toContain("ajouté à la fin");
    expect((await list()).map((g) => g.name)).toEqual(["Ascendrya", "Lumiraw", "Underguild", "Projet 4", "Projet 5", "Projet 6", "Ghostline"]);
    expect((await card())?.published).toBe(true);
  });

  it("relancé, ne touche plus à rien (modifications de l'admin gardées)", async () => {
    run();
    await db.update(games).set({ pitch: "Texte modifié", published: false }).where(eq(games.slug, "ghostline"));
    const before = await list();
    expect(run()).toContain("déjà sur Kalyos");
    expect(await list()).toEqual(before);
  });
});
