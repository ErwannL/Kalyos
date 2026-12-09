// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { media } from "@/db/schema";
import { seedContent } from "@/db/seed";
import { NotFoundError } from "./errors";
import { deleteGame, listAllGames, saveGame, setGamePublished } from "./games";
import { getPressAdmin, getPressPublic, savePress } from "./press";
import { gameSchema, pressSchema } from "./validation";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

const addMedia = async (id: string) => {
  await db.insert(media).values({ id, storageKey: `${id.padEnd(32, "0")}.png`, filename: `${id}.png`, mime: "image/png", size: 1, alt: `Alt ${id}`, createdAt: new Date() });
};

describe("espace presse : validation", () => {
  it("applique les valeurs par défaut, dédoublonne les ids et borne les longueurs", () => {
    expect(pressSchema.parse({})).toEqual({ studioText: "", contact: "", mediaIds: [], gameIds: [] });
    expect(pressSchema.parse({ mediaIds: ["a", "a", "b"] }).mediaIds).toEqual(["a", "b"]);
    expect(pressSchema.safeParse({ studioText: "x".repeat(10_001) }).success).toBe(false);
    expect(pressSchema.safeParse({ contact: "x".repeat(2_001) }).success).toBe(false);
    expect(pressSchema.safeParse({ mediaIds: [""] }).success).toBe(false);
    expect(pressSchema.safeParse({ gameIds: 12 }).success).toBe(false);
  });
});

describe("espace presse : seed et lecture", () => {
  it("le seed met « À compléter » en contact, laisse la présentation vide, et est idempotent", async () => {
    await seedContent(db);
    await seedContent(db);
    const { settings, kitMediaIds, gameIds } = await getPressAdmin(db);
    expect(settings.contact).toBe("À compléter");
    expect(settings.studioText).toBe("");
    expect(kitMediaIds).toEqual([]);
    expect(gameIds).toEqual([]);
  });

  it("sans sélection, présente tous les jeux publiés (et pas les brouillons)", async () => {
    await seedContent(db);
    const [first] = await listAllGames(db);
    await setGamePublished(db, first!.id, false);
    const pub = await getPressPublic(db);
    expect(pub.games).toHaveLength(5);
    expect(pub.games.map((g) => g.id)).not.toContain(first!.id);
    expect(pub.kit).toEqual([]);
  });
});

describe("espace presse : CRUD", () => {
  it("crée puis modifie : textes, médias du kit et jeux, dans l'ordre choisi", async () => {
    await seedContent(db);
    await addMedia("m1");
    await addMedia("m2");
    const [g1, g2] = await listAllGames(db);
    await savePress(db, pressSchema.parse({ studioText: "Texte", contact: "a@b.c", mediaIds: ["m2", "m1"], gameIds: [g2!.id, g1!.id] }));
    let pub = await getPressPublic(db);
    expect(pub).toMatchObject({ studioText: "Texte", contact: "a@b.c" });
    expect(pub.kit.map((m) => m.id)).toEqual(["m2", "m1"]);
    expect(pub.games.map((g) => g.id)).toEqual([g2!.id, g1!.id]);

    await savePress(db, pressSchema.parse({ studioText: "Autre", mediaIds: ["m1"], gameIds: [g1!.id] }));
    pub = await getPressPublic(db);
    expect(pub).toMatchObject({ studioText: "Autre", contact: "" });
    expect(pub.kit.map((m) => m.id)).toEqual(["m1"]);
    expect(pub.games.map((g) => g.id)).toEqual([g1!.id]);

    await savePress(db, pressSchema.parse({}));
    expect((await getPressAdmin(db)).kitMediaIds).toEqual([]);
  });

  it("refuse un média ou un jeu inexistant sans rien écrire", async () => {
    await addMedia("m1");
    await expect(savePress(db, pressSchema.parse({ studioText: "X", mediaIds: ["m1", "nope"] }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(savePress(db, pressSchema.parse({ gameIds: ["nope"] }))).rejects.toBeInstanceOf(NotFoundError);
    expect((await getPressAdmin(db)).settings.studioText).toBe("");
  });

  it("supprimer un média ou un jeu le retire des sélections ; un jeu masqué disparaît de la page", async () => {
    await addMedia("m1");
    const { game } = await saveGame(db, gameSchema.parse({ slug: "a", name: "A", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", published: "on" }));
    const { game: other } = await saveGame(db, gameSchema.parse({ slug: "b", name: "B", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", published: "on" }));
    await savePress(db, pressSchema.parse({ mediaIds: ["m1"], gameIds: [game.id, other.id] }));
    await setGamePublished(db, other.id, false);
    expect((await getPressPublic(db)).games.map((g) => g.slug)).toEqual(["a"]);
    await deleteGame(db, game.id);
    await db.delete(media);
    const admin = await getPressAdmin(db);
    expect(admin.gameIds).toEqual([other.id]);
    expect(admin.kitMediaIds).toEqual([]);
  });
});
