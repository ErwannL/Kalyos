import { describe, expect, it } from "vitest";
import { buildTree, findFolder, flattenGames, gameTrail, mapGames, overflow, type FolderRow, type GameRow, type LevelItem } from "./tree";

const folder = (id: string, parentId: string | null = null, sortOrder = 0): FolderRow => ({ id, slug: id, name: id, parentId, sortOrder });
const game = (slug: string, folderId: string | null = null, sortOrder = 0): GameRow => ({ slug, name: slug, folderId, sortOrder });
/** `a, dossier(b, c)` */
const show = (items: LevelItem<GameRow>[]): string =>
  items.map((i) => (i.kind === "game" ? i.game.slug : `${i.slug}(${show(i.items)})`)).join(", ");

describe("arbre des jeux", () => {
  it("range l'accueil comme demandé : 5 jeux et le dossier des jeux de voitures", () => {
    const games = ["ascendrya", "lumiraw", "ghostline", "deep-sweep", "octorail", "tuer-hier", "nordlys"].map((s, i) =>
      game(s, s === "ghostline" || s === "nordlys" ? "voitures" : null, i),
    );
    const tree = buildTree([folder("voitures", null, 2)], games);
    expect(show(tree)).toBe("ascendrya, lumiraw, voitures(ghostline, nordlys), deep-sweep, octorail, tuer-hier");
    expect(flattenGames(tree)).toHaveLength(7);
  });

  it("sous-dossiers : compte tous les jeux et retrouve le chemin d'un dossier et d'un jeu", () => {
    const tree = buildTree([folder("a"), folder("b", "a"), folder("c")], [game("x", "b"), game("y", "a", 1), game("z", "c")]);
    expect(show(tree)).toBe("a(b(x), y), c(z)");
    expect(tree[0]).toMatchObject({ kind: "folder", count: 2 });
    expect(findFolder(tree, (f) => f.slug === "b")?.map((f) => f.slug)).toEqual(["a", "b"]);
    expect(findFolder(tree, (f) => f.slug === "inconnu")).toBeNull();
    expect(gameTrail(tree, "x").map((f) => f.slug)).toEqual(["a", "b"]);
    expect(gameTrail(tree, "y").map((f) => f.slug)).toEqual(["a"]);
    expect(gameTrail(tree, "inconnu")).toEqual([]);
  });

  it("dossier vide (ou qui ne contient que des dossiers vides) : retiré, sauf pour l'admin", () => {
    const folders = [folder("vide"), folder("vide-dedans", "vide")];
    expect(show(buildTree(folders, [game("x")]))).toBe("x");
    expect(show(buildTree(folders, [game("x")], { keepEmpty: true }))).toBe("vide(vide-dedans()), x");
  });

  it("données incohérentes (dossier inconnu, dossiers en boucle) : aucun jeu ne disparaît", () => {
    const folders = [folder("a", "b"), folder("b", "a")];
    expect(show(buildTree(folders, [game("x", "a", 1), game("y", "inconnu", 2), game("z", null, 3)]))).toBe("x, y, z");
  });

  it("mapGames garde le rangement", () => {
    const tree = mapGames(buildTree([folder("a")], [game("x", "a")]), (g) => ({ slug: g.slug.toUpperCase() }));
    expect(gameTrail(tree, "X").map((f) => f.slug)).toEqual(["a"]);
  });
});

describe("limite de 6 éléments par niveau", () => {
  const six = Array.from({ length: 6 }, (_, i) => game(`j${i}`, null, i));

  it("refuse un 7e élément à l'accueil ou dans un dossier", () => {
    expect(overflow(buildTree([], six), buildTree([], [...six, game("j6")]))).toEqual({ folder: null });
    const inFolder = six.map((g) => ({ ...g, folderId: "a" }));
    const after = buildTree([folder("a")], [...inFolder, game("j6", "a")]);
    expect(overflow(buildTree([folder("a")], inFolder), after)?.folder?.slug).toBe("a");
  });

  it("accueil plein : un dossier vide ne compte pas, on peut donc le créer puis y ranger un jeu", () => {
    const full = buildTree([], six);
    expect(overflow(full, buildTree([folder("a")], six))).toBeNull();
    expect(overflow(full, buildTree([folder("a")], [...six.slice(1), game("j0", "a")]))).toBeNull();
  });

  it("niveau déjà trop plein : on peut le vider, pas le remplir davantage", () => {
    const seven = [...six, game("j6")];
    const before = buildTree([], seven);
    expect(overflow(before, buildTree([folder("a")], [...seven.slice(1), game("j0", "a")]))).toBeNull();
    expect(overflow(before, before)).toBeNull();
    expect(overflow(before, buildTree([], [...seven, game("j7")]))).toEqual({ folder: null });
  });
});
