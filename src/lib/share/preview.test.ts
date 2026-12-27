// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { buildTree, type FolderRow } from "@/lib/content/tree";
import { drawable } from "./image";
import { onceCache } from "./once";
import { buildPreview, previewDescription, previewFingerprint, previewImagePath, previewLabels } from "./preview";

const SITE = "https://kalyos.test";
const game = (name: string, sortOrder: number, folderId: string | null = null) => ({ slug: name.toLowerCase(), name, genre: `Genre de ${name}`, folderId, sortOrder });
const cars: FolderRow = { id: "v", slug: "jeux-de-voitures", name: "Jeux de voitures", parentId: null, sortOrder: 2 };
const games = [
  game("Ascendrya", 0),
  game("Lumiraw", 1),
  game("Ghostline", 2, "v"),
  game("NORDLYS", 3, "v"),
  game("Deep Sweep", 4),
  game("Octorail", 5),
  game("Tuer Hier", 6),
];
const home = (lang: "fr" | "en" = "fr", list = games, url = SITE) => buildPreview(buildTree([cars], list), lang, url);

describe("description de l'aperçu", () => {
  it("cite les éléments de l'accueil, les dossiers par leur nom, avec le total des jeux", () => {
    expect(previewDescription(home())).toBe(
      "Kalyos, studio indépendant d'Erwann, Pierre et Akan. 7 jeux : Ascendrya, Lumiraw, Jeux de voitures, Deep Sweep, Octorail et Tuer Hier.",
    );
    expect(previewDescription(home("en"))).toBe(
      "Kalyos, the independent studio of Erwann, Pierre and Akan. 7 games: Ascendrya, Lumiraw, Jeux de voitures, Deep Sweep, Octorail and Tuer Hier.",
    );
  });

  it("accorde au singulier et se passe de liste sans jeu", () => {
    expect(previewDescription(home("fr", [game("Seul", 0)]))).toMatch(/Akan\. 1 jeu : Seul\.$/);
    expect(previewDescription(home("fr", []))).toBe("Kalyos, studio indépendant d'Erwann, Pierre et Akan.");
    expect(previewDescription(home("en", []))).toBe("Kalyos, the independent studio of Erwann, Pierre and Akan.");
  });

  it("garde six éléments au plus, le total restant entier", () => {
    const preview = home("fr", Array.from({ length: 50 }, (_, i) => game(`Jeu ${i}`, i)));
    expect(preview.items).toHaveLength(6);
    expect(preview.total).toBe(50);
  });
});

describe("image d'aperçu : contenu et adresse", () => {
  it("un dossier annonce son nombre de jeux, un jeu son genre", () => {
    const preview = home();
    expect(preview.items[2]).toEqual({ kind: "folder", name: "Jeux de voitures", count: 2 });
    expect(previewLabels(preview).details.slice(1, 3)).toEqual(["Genre de Lumiraw", "2 jeux"]);
    expect(previewLabels(preview).total).toBe("7 jeux");
    expect(preview.host).toBe("kalyos.test");
  });

  it("l'adresse porte l'empreinte, et la langue seulement en anglais", () => {
    expect(previewImagePath(home())).toBe(`/og-image.png?v=${previewFingerprint(home())}`);
    expect(previewImagePath(home("en"))).toBe(`/og-image.png?v=${previewFingerprint(home("en"))}&lang=en`);
    expect(previewFingerprint(home())).toBe(previewFingerprint(home()));
  });

  it("l'empreinte suit le contenu affiché, l'hôte et la langue", () => {
    const base = previewFingerprint(home());
    const renamed = games.map((g) => (g.name === "Lumiraw" ? { ...g, name: "Lumiraw 2" } : g));
    const inFolder = [...games, game("Virage", 7, "v")];
    const others = [home("fr", renamed), home("fr", inFolder), home("fr", games, "https://autre.test"), home("en")];
    expect(new Set([base, ...others.map(previewFingerprint)]).size).toBe(others.length + 1);
  });

  it("ne dessine que des caractères latins", () => {
    expect(drawable("  Été à Łódź 🚗 漢字 ")).toBe("Été à Łódź");
  });
});

describe("cache des images", () => {
  it("ne calcule qu'une fois par clé, demandes simultanées comprises", async () => {
    const cache = onceCache<number>(2);
    const compute = vi.fn(async () => 1);
    await Promise.all([cache("a", compute), cache("a", compute)]);
    await cache("a", compute);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("reste borné en oubliant la clé la moins récemment demandée", async () => {
    const cache = onceCache<string>(2);
    const compute = vi.fn(async () => "x");
    for (const key of ["a", "b", "a", "c"]) await cache(key, compute);
    expect(compute).toHaveBeenCalledTimes(3);
    await cache("a", compute);
    expect(compute).toHaveBeenCalledTimes(3);
    await cache("b", compute);
    expect(compute).toHaveBeenCalledTimes(4);
  });

  it("ne garde pas un échec", async () => {
    const cache = onceCache<number>(2);
    await expect(cache("a", async () => Promise.reject(new Error("raté")))).rejects.toThrow("raté");
    await expect(cache("a", async () => 2)).resolves.toBe(2);
  });
});
