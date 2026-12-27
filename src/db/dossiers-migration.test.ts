// @vitest-environment node
// drizzle/0022_dossiers_jeux.sql s'applique à une base de production déjà remplie, aux textes retouchés dans l'admin : elle ne
// doit changer que le rangement. Les migrations précédentes sont rejouées à la main pour s'arrêter juste avant elle.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./client";

const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
const TARGET = "0022_dossiers_jeux";
let db: Db;

async function apply(tag: string) {
  for (const sql of readFileSync(`drizzle/${tag}.sql`, "utf8").split("--> statement-breakpoint")) await db.$client.execute(sql);
}

const rows = async (sql: string) => (await db.$client.execute(sql)).rows.map((r) => ({ ...r }));

/** La production : 7 jeux à plat, des textes modifiés dans l'admin, NORDLYS avec un autre genre et un autre lien. */
async function insert(slugs: string[]) {
  for (const [i, slug] of slugs.entries()) {
    const nordlys = slug === "nordlys";
    await db.$client.execute({
      sql: `INSERT INTO games (id, slug, name, pitch, description, status, genre, accent_color, external_url, published, sort_order, updated_at)
            VALUES (?, ?, ?, ?, 'Texte de l''admin', 'sorti', ?, '#112233', ?, 1, ?, 1000)`,
      args: [`id-${slug}`, slug, `Nom ${slug}`, `Accroche ${slug}`, nordlys ? "Rallye" : "Genre", nordlys ? "https://ailleurs.example/nordlys/" : null, i],
    });
  }
}

const PROD = ["ascendrya", "lumiraw", "ghostline", "deep-sweep", "octorail", "tuer-hier", "nordlys"];

beforeEach(async () => {
  db = createDb(":memory:");
  const before = journal.entries.map((e) => e.tag);
  for (const tag of before.slice(0, before.indexOf(TARGET))) await apply(tag);
});
afterEach(() => db.$client.close());

describe("migration 0022 : dossiers", () => {
  it.each([
    [PROD, ["ghostline", "nordlys"]],
    [PROD.filter((s) => s !== "nordlys"), ["ghostline"]],
    [PROD.filter((s) => s !== "ghostline"), ["nordlys"]],
  ])("sur %j, range %j sans changer un autre champ", async (slugs, inside) => {
    await insert(slugs);
    const before = await rows("SELECT * FROM games ORDER BY sort_order");
    await apply(TARGET);
    const folders = await rows("SELECT * FROM game_folders");
    expect(folders).toEqual([
      expect.objectContaining({ slug: "jeux-de-voitures", name: "Jeux de voitures", parent_id: null, sort_order: slugs.indexOf(inside[0]!) }),
    ]);
    expect(folders[0]!.id).toMatch(/^[0-9a-f]{32}$/);
    const after = await rows("SELECT * FROM games ORDER BY sort_order");
    expect(after).toEqual(before.map((g) => ({ ...g, folder_id: inside.includes(g.slug as string) ? folders[0]!.id : null })));
  });

  it.each([[PROD.filter((s) => s !== "ghostline" && s !== "nordlys")], [[]]])("sur %j : rien n'est créé, sans erreur", async (slugs) => {
    await insert(slugs);
    await apply(TARGET);
    expect(await rows("SELECT * FROM game_folders")).toEqual([]);
    expect(await rows("SELECT slug FROM games WHERE folder_id IS NOT NULL")).toEqual([]);
  });
});
