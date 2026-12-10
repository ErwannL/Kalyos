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

  it("compte 6 jeux : 4 en cours, 2 en projet, 4 provisoires", () => {
    expect(GAMES).toHaveLength(6);
    expect(GAMES.filter((g) => g.statut === "en-cours")).toHaveLength(4);
    expect(GAMES.filter((g) => g.statut === "en-projet")).toHaveLength(2);
    expect(GAMES.filter((g) => g.placeholder)).toHaveLength(4);
  });

  it("renvoie undefined pour un slug inconnu", () => {
    expect(getGame("inconnu")).toBeUndefined();
  });
});
