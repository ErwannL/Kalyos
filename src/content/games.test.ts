import { describe, expect, it } from "vitest";
import { GAMES } from "./games";

const getGame = (slug: string) => GAMES.find((g) => g.slug === slug);

describe("games", () => {
  it("a des slugs uniques", () => {
    const slugs = GAMES.map((g) => g.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("contient Ascendrya, réel et lié à ascendrya.com", () => {
    const g = getGame("ascendrya");
    expect(g?.statut).toBe("en-cours");
    expect(g?.placeholder).toBeUndefined();
    expect(g?.lien).toBe("https://ascendrya.com");
  });

  it("contient Lumiraw en projet 2, réel et lié à son site", () => {
    expect(GAMES[1]?.slug).toBe("lumiraw");
    const g = getGame("lumiraw");
    expect(g?.nom).toBe("Lumiraw");
    expect(g?.placeholder).toBeUndefined();
    expect(g?.lien).toBe("https://games.unicorn-geological.ts.net:8443");
  });

  it("contient Ghostline en projet 3, sorti et lié à son adresse", () => {
    expect(GAMES[2]?.slug).toBe("ghostline");
    const g = getGame("ghostline");
    expect(g?.nom).toBe("Ghostline");
    expect(g?.statut).toBe("sorti");
    expect(g?.placeholder).toBeUndefined();
    expect(g?.lien).toBe("https://games.unicorn-geological.ts.net:10000");
  });

  it("contient Deep Sweep en projet 4, sorti et lié à son adresse", () => {
    expect(GAMES[3]?.slug).toBe("deep-sweep");
    const g = getGame("deep-sweep");
    expect(g?.nom).toBe("Deep Sweep");
    expect(g?.statut).toBe("sorti");
    expect(g?.placeholder).toBeUndefined();
    // Barre finale comprise : le jeu est servi dans un sous-dossier, à côté de Ghostline.
    expect(g?.lien).toBe("https://games.unicorn-geological.ts.net:10000/deep-sweep/");
  });

  it("contient Octorail en projet 5, sorti et lié à sa page de téléchargement", () => {
    expect(GAMES[4]?.slug).toBe("octorail");
    const g = getGame("octorail");
    expect(g?.nom).toBe("Octorail");
    expect(g?.statut).toBe("sorti");
    expect(g?.placeholder).toBeUndefined();
    // Barre finale comprise : la page est servie dans un sous-dossier, à côté de Ghostline.
    expect(g?.lien).toBe("https://games.unicorn-geological.ts.net:10000/octorail/");
  });

  it("contient Tuer Hier en projet 6, en cours et lié à son adresse", () => {
    expect(GAMES[5]?.slug).toBe("tuer-hier");
    const g = getGame("tuer-hier");
    expect(g?.nom).toBe("Tuer Hier");
    expect(g?.statut).toBe("en-cours");
    expect(g?.placeholder).toBeUndefined();
    // Barre finale comprise : le jeu est servi dans un sous-dossier, à côté de Ghostline.
    expect(g?.lien).toBe("https://games.unicorn-geological.ts.net:10000/tuer-hier/");
  });

  it("compte 6 jeux : 3 sortis, 3 en cours, plus aucun en projet ni provisoire", () => {
    expect(GAMES).toHaveLength(6);
    expect(GAMES.filter((g) => g.statut === "sorti")).toHaveLength(3);
    expect(GAMES.filter((g) => g.statut === "en-cours")).toHaveLength(3);
    expect(GAMES.filter((g) => g.statut === "en-projet")).toHaveLength(0);
    expect(GAMES.filter((g) => g.placeholder)).toHaveLength(0);
  });

  it("renvoie undefined pour un slug inconnu", () => {
    expect(getGame("inconnu")).toBeUndefined();
  });
});
