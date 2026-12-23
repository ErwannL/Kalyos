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

  it("compte 6 jeux : 2 sortis, 2 en cours, 2 en projet, 2 provisoires", () => {
    expect(GAMES).toHaveLength(6);
    expect(GAMES.filter((g) => g.statut === "sorti")).toHaveLength(2);
    expect(GAMES.filter((g) => g.statut === "en-cours")).toHaveLength(2);
    expect(GAMES.filter((g) => g.statut === "en-projet")).toHaveLength(2);
    expect(GAMES.filter((g) => g.placeholder)).toHaveLength(2);
  });

  it("renvoie undefined pour un slug inconnu", () => {
    expect(getGame("inconnu")).toBeUndefined();
  });
});
