import { describe, expect, it } from "vitest";
import { countGames, filterSections, LOOSE_ID, NO_FILTERS, toSections, type FilterableGame } from "./game-filter";
import type { LevelItem } from "./tree";

type G = FilterableGame & { slug: string };
const game = (slug: string, over: Partial<G> = {}): G => ({ slug, name: slug, genre: "Test", status: "sorti", play: [], ...over });
const g = (x: G): LevelItem<G> => ({ kind: "game", game: x });
const folder = (slug: string, items: LevelItem<G>[]): LevelItem<G> => ({ kind: "folder", id: slug, slug, name: slug, items, count: 0 });

const tree: LevelItem<G>[] = [
  g(game("asc", { name: "Ascendrya", genre: "Idle game", status: "en-cours" })),
  folder("voitures", [
    g(game("gho", { name: "Ghostline", genre: "Course", play: ["navigateur"] })),
    folder("rallye", [g(game("nor", { name: "NORDLYS", genre: "Rallye de nuit", status: "en-cours", play: ["telechargement"] }))]),
  ]),
  g(game("eli", { name: "Élite", genre: "Réflexion", status: "en-projet" })),
];
const slugs = (s: ReturnType<typeof toSections<G>>): string[] => s.flatMap((x) => [...x.games.map((y) => y.slug), ...slugs(x.sub)]);
const found = (f: Partial<typeof NO_FILTERS>) => slugs(filterSections(toSections(tree), { ...NO_FILTERS, ...f }));

describe("toSections", () => {
  it("dossiers d'abord (sous-dossiers compris), puis les jeux hors dossier", () => {
    const sections = toSections(tree);
    expect(sections.map((s) => [s.id, s.name])).toEqual([["voitures", "voitures"], [LOOSE_ID, null]]);
    expect(sections[0]!.sub.map((s) => s.id)).toEqual(["rallye"]);
    expect(countGames(sections)).toBe(4);
  });

  it("sans jeu à l'accueil, pas de section « hors dossier » ; sans jeu du tout, rien", () => {
    expect(toSections([folder("a", [g(game("x"))])]).map((s) => s.id)).toEqual(["a"]);
    expect(toSections([])).toEqual([]);
  });
});

describe("filterSections", () => {
  it("cherche dans le nom et le genre, sans tenir compte des accents ni de la casse", () => {
    expect(found({ query: "  ELITE " })).toEqual(["eli"]);
    expect(found({ query: "reflexion" })).toEqual(["eli"]);
    expect(found({ query: "rallye" })).toEqual(["nor"]);
    expect(found({ query: "zzz" })).toEqual([]);
  });

  it("filtre par lieu de jeu, statut et dossier, et combine les filtres", () => {
    expect(found({ play: "navigateur" })).toEqual(["gho"]);
    expect(found({ play: "telechargement" })).toEqual(["nor"]);
    expect(found({ status: "en-cours" })).toEqual(["nor", "asc"]);
    expect(found({ folder: "voitures" })).toEqual(["gho", "nor"]);
    expect(found({ folder: LOOSE_ID, status: "en-projet" })).toEqual(["eli"]);
    expect(found({ folder: "voitures", status: "en-projet" })).toEqual([]);
  });

  it("garde un dossier dont seul un sous-dossier correspond", () => {
    const [s] = filterSections(toSections(tree), { ...NO_FILTERS, query: "nord" });
    expect([s!.id, s!.games.length, s!.sub.map((x) => x.id)]).toEqual(["voitures", 0, ["rallye"]]);
  });

  it.each([50, 150])("%i jeux répartis en dossiers : rien ne se perd", (n) => {
    const many: LevelItem<G>[] = Array.from({ length: 5 }, (_, d) =>
      folder(`d${d}`, Array.from({ length: n / 5 }, (_, i) => g(game(`j${d}-${i}`, { name: `Jeu ${d * (n / 5) + i}`, status: i % 2 ? "sorti" : "en-cours" })))),
    );
    const sections = toSections(many);
    expect(countGames(filterSections(sections, NO_FILTERS))).toBe(n);
    expect(countGames(filterSections(sections, { ...NO_FILTERS, status: "sorti" }))).toBe(n / 2);
    expect(countGames(filterSections(sections, { ...NO_FILTERS, folder: "d3" }))).toBe(n / 5);
    expect(slugs(filterSections(sections, { ...NO_FILTERS, query: `Jeu ${n - 1}` }))).toHaveLength(1);
  });
});
