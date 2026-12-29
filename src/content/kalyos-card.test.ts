// @vitest-environment node
// deploy/games/kalyos-card.mjs pose la carte d'un jeu dans la base de production, sans passer par le seed : ce test lance le
// vrai script sur une base migrée et vérifie qu'il donne la même carte que src/content/games.ts.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { asc, eq, inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db/client";
import { games } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { GAMES } from "./games";

const SCRIPT = path.resolve("deploy/games/kalyos-card.mjs");
const CARDS = [
  { slug: "ghostline", nom: "Ghostline", index: 2, old: { slug: "projet-3", name: "Projet 3" } },
  { slug: "deep-sweep", nom: "Deep Sweep", index: 3, old: { slug: "projet-4", name: "Projet 4" } },
  { slug: "octorail", nom: "Octorail", index: 4, old: { slug: "projet-5", name: "Projet 5" } },
  { slug: "tuer-hier", nom: "Tuer Hier", index: 5, old: { slug: "projet-6", name: "Projet 6" } },
];
const OTHERS = ["nordlys", "ricochet"];
let dir: string;
let file: string;
let db: Db;

/** Comme les install.sh : script lu sur l'entrée standard, base puis slug en arguments. */
const start = (...args: string[]) =>
  spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "-", ...args], { input: readFileSync(SCRIPT), encoding: "utf8" });
const run = (slug: string) => {
  const r = start(file, slug);
  expect(r.stderr).toBe("");
  expect(r.status).toBe(0);
  return r.stdout;
};
const list = () => db.select().from(games).orderBy(asc(games.sortOrder));

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "kalyos-card-"));
  file = path.join(dir, "kalyos.db");
  db = createDb(`file:${file}`);
  await migrate(db, { migrationsFolder: "drizzle" });
  await seedContent(db);
  // Base de production d'avant ces jeux : « Projet 3 » à « Projet 6 » provisoires, de la troisième à la sixième place.
  // NORDLYS et Ricochet sont arrivés après eux, sans ce script.
  await db.delete(games).where(inArray(games.slug, OTHERS));
  for (const { slug, old } of CARDS) {
    await db
      .update(games)
      .set({ ...old, pitch: "Bientôt dévoilé.", description: "", status: "en-cours", genre: "À définir", accentColor: "#7ee0b5", externalUrl: null, placeholder: true })
      .where(eq(games.slug, slug));
  }
});
afterEach(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

describe.each(CARDS)("carte $nom en production", ({ slug, nom, index, old }) => {
  it(`remplace « ${old.name} » encore provisoire, à la même place, avec les textes du catalogue`, async () => {
    const before = await list();
    expect(run(slug)).toContain(`${nom} remplace « ${old.name} »`);
    const after = await list();
    expect(after.map((g) => g.slug)).toEqual(before.map((g) => (g.slug === old.slug ? slug : g.slug)));
    const ref = GAMES.find((g) => g.slug === slug)!;
    expect(after[index]).toMatchObject({
      id: before[index]!.id,
      name: ref.nom,
      pitch: ref.pitch,
      description: ref.pitch,
      status: ref.statut,
      genre: ref.genre,
      accentColor: ref.couleur,
      externalUrl: ref.lien,
      placeholder: false,
      published: true,
      sortOrder: before[index]!.sortOrder,
    });
    expect(Math.abs(after[index]!.updatedAt.getTime() - Date.now())).toBeLessThan(60_000);
    // Les autres jeux n'ont pas bougé.
    expect(after.filter((g) => g.slug !== slug)).toEqual(before.filter((g) => g.slug !== old.slug));
  });

  it(`garde un « ${old.name} » déjà modifié dans l'admin et ajoute ${nom} à la fin`, async () => {
    await db.update(games).set({ name: "Underguild", placeholder: false }).where(eq(games.slug, old.slug));
    const before = await list();
    expect(run(slug)).toContain(`${nom} ajouté à la fin`);
    const after = await list();
    expect(after.slice(0, -1)).toEqual(before);
    expect(after.at(-1)).toMatchObject({ slug, name: nom, published: true, placeholder: false });
  });

  it("relancé, ne touche plus à rien (modifications de l'admin gardées)", async () => {
    run(slug);
    await db.update(games).set({ pitch: "Texte modifié", published: false }).where(eq(games.slug, slug));
    const before = await list();
    expect(run(slug)).toContain(`${nom} est déjà sur Kalyos`);
    expect(await list()).toEqual(before);
  });
});

describe("carte en production : les quatre jeux", () => {
  it.each([
    [["ghostline", "deep-sweep", "octorail", "tuer-hier"]],
    [["tuer-hier", "octorail", "deep-sweep", "ghostline"]],
    [["deep-sweep", "tuer-hier", "ghostline", "octorail"]],
  ])("posés dans l'ordre %j, ils donnent l'accueil du catalogue", async (order) => {
    for (const slug of order) run(slug);
    expect((await list()).map((g) => g.slug)).toEqual(GAMES.map((g) => g.slug).filter((s) => !OTHERS.includes(s)));
  });

  it("slug inconnu ou manquant : erreur claire, code 1, base intacte", async () => {
    const before = await list();
    for (const args of [[file, "projet-6"], [file, ""], [file]]) {
      const r = start(...args);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("jeu inconnu");
      expect(r.stderr).toContain("ghostline, deep-sweep, octorail ou tuer-hier");
      expect(r.stdout).toBe("");
    }
    expect(await list()).toEqual(before);
  });

  it("base absente : erreur claire, code 1, aucun fichier créé", () => {
    const missing = path.join(dir, "absente.db");
    const r = start(missing, "deep-sweep");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("base introuvable");
    expect(() => readFileSync(missing)).toThrow();
  });
});
