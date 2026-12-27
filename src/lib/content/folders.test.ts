// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { FolderNotEmptyError, FolderParentError, LevelFullError, NotFoundError } from "./errors";
import { deleteFolder, folderPaths, listFolders, moveFolder, publicGameTree, saveFolder } from "./folders";
import { deleteGame, listAllGames, moveGame, saveGame, setGamePublished } from "./games";
import type { LevelItem } from "./tree";
import { folderSchema, gameSchema } from "./validation";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

const input = (slug: string, extra: Record<string, unknown> = {}) =>
  gameSchema.parse({ slug, name: slug, pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233", published: "on", ...extra });
const game = async (slug: string, extra: Record<string, unknown> = {}) => (await saveGame(db, input(slug, extra))).game;
const draft = (slug: string, extra: Record<string, unknown> = {}) => game(slug, { published: null, ...extra });
const folder = (name: string, parentId = "", extra: Record<string, unknown> = {}) => saveFolder(db, folderSchema.parse({ name, parentId, ...extra }));
const fill = async (n: number, extra: Record<string, unknown> = {}, prefix = "g") => {
  const made = [];
  for (let i = 0; i < n; i++) made.push(await game(`${prefix}${i}`, extra));
  return made;
};

/** Arbre lisible : jeux par slug, dossiers par `[nom, ...contenu]`. */
const shape = (items: LevelItem<{ slug: string }>[]): unknown[] => items.map((i) => (i.kind === "game" ? i.game.slug : [i.name, ...shape(i.items)]));
const visible = async () => shape(await publicGameTree(db));
/** `sort_order` de tout, jeux et dossiers mêlés. */
const ranks = async () =>
  [...(await listFolders(db)).map((f) => [f.name, f.sortOrder] as const), ...(await listAllGames(db)).map((g) => [g.slug, g.sortOrder] as const)]
    .sort((a, b) => a[1] - b[1])
    .map(([name, order]) => `${order}:${name}`);

describe("dossiers : création et modification", () => {
  it("calcule l'adresse depuis le nom, sans la changer au renommage", async () => {
    const a = await folder("Jeux de Voitures !");
    const b = await folder("jeux de voitures");
    const c = await folder("Jeux de voitures");
    expect([a.slug, b.slug, c.slug]).toEqual(["jeux-de-voitures", "jeux-de-voitures-2", "jeux-de-voitures-3"]);
    expect((await folder("Œuvres d'été")).slug).toBe("oeuvres-d-ete");
    expect((await folder("???")).slug).toBe("dossier");
    const renamed = await saveFolder(db, folderSchema.parse({ id: a.id, name: "Courses" }));
    expect(renamed).toMatchObject({ name: "Courses", slug: "jeux-de-voitures" });
  });

  it("valide le nom", () => {
    expect(folderSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(folderSchema.safeParse({ name: "x".repeat(61) }).success).toBe(false);
  });

  it("refuse un parent inconnu, soi-même ou un descendant", async () => {
    const a = await folder("A");
    const b = await folder("B", a.id);
    const c = await folder("C", b.id);
    await expect(folder("D", "inconnu")).rejects.toThrow(NotFoundError);
    for (const parentId of [a.id, b.id, c.id]) {
      await expect(saveFolder(db, folderSchema.parse({ id: a.id, name: "A", parentId }))).rejects.toThrow(FolderParentError);
    }
    await expect(saveFolder(db, folderSchema.parse({ id: "inconnu", name: "Z" }))).rejects.toThrow(NotFoundError);
    expect(folderPaths(await listFolders(db)).map((o) => o.label)).toEqual(["A", "A / B", "A / B / C"]);
  });

  it("peut ranger un jeu à la création", async () => {
    const [first] = await fill(6);
    const f = await folder("Voitures", "", { gameId: first!.id });
    expect(await visible()).toEqual(["g1", "g2", "g3", "g4", "g5", ["Voitures", "g0"]]);
    expect((await listAllGames(db)).find((g) => g.id === first!.id)?.folderId).toBe(f.id);
    await expect(folder("Autre", "", { gameId: "inconnu" })).rejects.toThrow(NotFoundError);
    expect(await listFolders(db)).toHaveLength(1);
  });
});

describe("dossiers : suppression", () => {
  it("seulement vide : ni jeu, même brouillon, ni dossier", async () => {
    const a = await folder("A");
    const b = await folder("B", a.id);
    await expect(deleteFolder(db, a.id)).rejects.toThrow(FolderNotEmptyError);
    const g = await draft("x", { folderId: b.id });
    await expect(deleteFolder(db, b.id)).rejects.toThrow(FolderNotEmptyError);
    await deleteGame(db, g.id);
    await deleteFolder(db, b.id);
    await deleteFolder(db, a.id);
    expect(await listFolders(db)).toEqual([]);
    await expect(deleteFolder(db, a.id)).rejects.toThrow(NotFoundError);
  });
});

describe("rangement : ordre", () => {
  it("place un nouvel élément à la fin de son niveau et numérote l'arbre en profondeur", async () => {
    await game("a");
    const f = await folder("F");
    await game("b");
    await game("c", { folderId: f.id });
    expect(await ranks()).toEqual(["0:a", "1:F", "2:c", "3:b"]);
    const sub = await folder("S", f.id);
    await game("d", { folderId: sub.id });
    await game("e", { folderId: f.id });
    expect(await ranks()).toEqual(["0:a", "1:F", "2:c", "3:S", "4:d", "5:e", "6:b"]);
  });

  it("un jeu ou un dossier qui change de niveau va à la fin du nouveau ; une simple modification ne bouge rien", async () => {
    const f = await folder("F");
    const g = await folder("G");
    const a = await game("a", { folderId: f.id });
    await game("b", { folderId: g.id });
    await saveGame(db, input("a", { id: a.id, folderId: g.id }));
    expect(await ranks()).toEqual(["0:F", "1:G", "2:b", "3:a"]);
    await saveGame(db, input("a", { id: a.id, folderId: g.id, name: "Renommé" }));
    expect((await listAllGames(db)).find((x) => x.id === a.id)?.sortOrder).toBe(3);
    await saveFolder(db, folderSchema.parse({ id: f.id, name: "F", parentId: g.id }));
    expect(await ranks()).toEqual(["0:G", "1:b", "2:a", "3:F"]);
  });

  it("monte et descend dans son niveau seulement, jeux et dossiers confondus", async () => {
    const a = await game("a");
    const f = await folder("F");
    await game("b", { folderId: f.id });
    const c = await game("c", { folderId: f.id });
    const d = await game("d");
    await moveGame(db, c.id, "up");
    expect(await ranks()).toEqual(["0:a", "1:F", "2:c", "3:b", "4:d"]);
    await moveGame(db, c.id, "up"); // premier de son dossier : n'en sort pas
    expect(await ranks()).toEqual(["0:a", "1:F", "2:c", "3:b", "4:d"]);
    await moveGame(db, d.id, "up"); // saute le dossier entier
    expect(await ranks()).toEqual(["0:a", "1:d", "2:F", "3:c", "4:b"]);
    await moveFolder(db, f.id, "up");
    await moveFolder(db, f.id, "up");
    expect(await ranks()).toEqual(["0:F", "1:c", "2:b", "3:a", "4:d"]);
    await moveFolder(db, f.id, "down");
    await moveGame(db, a.id, "down");
    expect(await ranks()).toEqual(["0:F", "1:c", "2:b", "3:a", "4:d"]);
    await expect(moveFolder(db, a.id, "up")).rejects.toThrow(NotFoundError);
    await expect(moveGame(db, f.id, "up")).rejects.toThrow(NotFoundError);
  });

  it("refuse de ranger un jeu dans un dossier inconnu", async () => {
    await expect(game("a", { folderId: "inconnu" })).rejects.toThrow(NotFoundError);
    expect(await listAllGames(db)).toEqual([]);
  });
});

describe("rangement : 6 éléments au plus par niveau", () => {
  const full = (name: string | null) => expect.objectContaining({ constructor: LevelFullError, folder: name });

  it("refuse de publier ou d'enregistrer un septième élément à l'accueil, sans rien écrire", async () => {
    await fill(6);
    const d = await draft("brouillon");
    await expect(game("septieme")).rejects.toEqual(full(null));
    await expect(setGamePublished(db, d.id, true)).rejects.toEqual(full(null));
    await expect(saveGame(db, input("brouillon", { id: d.id }))).rejects.toEqual(full(null));
    expect((await listAllGames(db)).filter((g) => g.published)).toHaveLength(6);
    expect(await listAllGames(db)).toHaveLength(7);
  });

  it("nomme le dossier plein", async () => {
    const f = await folder("Voitures");
    await fill(6, { folderId: f.id });
    await expect(game("x", { folderId: f.id })).rejects.toEqual(full("Voitures"));
  });

  it("un dossier vide ne compte pas, mais compte dès qu'il contient un jeu publié", async () => {
    const [first, second] = await fill(5);
    const f = await folder("F");
    await game("sixieme");
    await folder("Vide");
    await expect(game("x", { folderId: f.id })).rejects.toEqual(full(null));
    // Y ranger un jeu de l'accueil ne change pas le compte ; le suivant libère une place.
    await saveGame(db, input("g0", { id: first!.id, folderId: f.id }));
    await saveGame(db, input("g1", { id: second!.id, folderId: f.id }));
    await game("x");
    expect(await publicGameTree(db)).toHaveLength(6);
  });

  it("refuse de déplacer un dossier dans un niveau plein, ou de publier dans un dossier qui ferait déborder son parent", async () => {
    const f = await folder("F");
    await fill(6, { folderId: f.id });
    const other = await folder("Autre");
    await game("o", { folderId: other.id });
    await expect(saveFolder(db, folderSchema.parse({ id: other.id, name: "Autre", parentId: f.id }))).rejects.toEqual(full("F"));
    const sub = await folder("S", f.id);
    await expect(game("s", { folderId: sub.id })).rejects.toEqual(full("F"));
    expect((await listFolders(db)).find((x) => x.id === other.id)?.parentId).toBeNull();
  });
});
