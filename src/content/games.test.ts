import { describe, expect, it } from "vitest";
import { GAME_FOLDERS, GAMES } from "./games";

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
    expect(g?.lien).toBe("https://kalyos.unicorn-geological.ts.net/lumiraw/");
  });

  it("contient Ghostline en projet 3, sorti et lié à son adresse", () => {
    expect(GAMES[2]?.slug).toBe("ghostline");
    const g = getGame("ghostline");
    expect(g?.nom).toBe("Ghostline");
    expect(g?.statut).toBe("sorti");
    expect(g?.placeholder).toBeUndefined();
    expect(g?.lien).toBe("https://kalyos.unicorn-geological.ts.net/ghostline/");
  });

  it("contient Deep Sweep en projet 4, sorti et lié à son adresse", () => {
    expect(GAMES[3]?.slug).toBe("deep-sweep");
    const g = getGame("deep-sweep");
    expect(g?.nom).toBe("Deep Sweep");
    expect(g?.statut).toBe("sorti");
    expect(g?.placeholder).toBeUndefined();
    // Barre finale comprise : le jeu est servi dans un sous-dossier, à côté de Ghostline.
    expect(g?.lien).toBe("https://kalyos.unicorn-geological.ts.net/deep-sweep/");
  });

  it("contient Octorail en projet 5, sorti et lié à sa page de téléchargement", () => {
    expect(GAMES[4]?.slug).toBe("octorail");
    const g = getGame("octorail");
    expect(g?.nom).toBe("Octorail");
    expect(g?.statut).toBe("sorti");
    expect(g?.placeholder).toBeUndefined();
    // Barre finale comprise : la page est servie dans un sous-dossier, à côté de Ghostline.
    expect(g?.lien).toBe("https://kalyos.unicorn-geological.ts.net/octorail/");
  });

  it("contient Tuer Hier en projet 6, en cours et lié à son adresse", () => {
    expect(GAMES[5]?.slug).toBe("tuer-hier");
    const g = getGame("tuer-hier");
    expect(g?.nom).toBe("Tuer Hier");
    expect(g?.statut).toBe("en-cours");
    expect(g?.placeholder).toBeUndefined();
    // Barre finale comprise : le jeu est servi dans un sous-dossier, à côté de Ghostline.
    expect(g?.lien).toBe("https://kalyos.unicorn-geological.ts.net/tuer-hier/");
  });

  it("contient NORDLYS en projet 7, en cours et lié à sa page sur Kalyos", () => {
    expect(GAMES[6]?.slug).toBe("nordlys");
    const g = getGame("nordlys");
    expect(g?.nom).toBe("NORDLYS");
    expect(g?.statut).toBe("en-cours");
    expect(g?.genre).toBe("Rallye de nuit, solo et multijoueur");
    expect(g?.placeholder).toBeUndefined();
    expect(g?.lien).toBe("https://kalyos.unicorn-geological.ts.net/nordlys");
  });

  it("annonce Ricochet en projet 8, sans lien tant que le jeu n'est pas en ligne", () => {
    expect(GAMES[7]?.slug).toBe("ricochet");
    const g = getGame("ricochet");
    expect(g?.nom).toBe("Ricochet");
    expect(g?.genre).toBe("Jeu de tir");
    expect(g?.placeholder).toBe(true);
    expect(g?.lien).toBeUndefined();
  });

  it("compte 8 jeux : 3 sortis, 5 en cours, aucun en projet, un seul provisoire", () => {
    expect(GAMES).toHaveLength(8);
    expect(GAMES.filter((g) => g.statut === "sorti")).toHaveLength(3);
    expect(GAMES.filter((g) => g.statut === "en-cours")).toHaveLength(5);
    expect(GAMES.filter((g) => g.statut === "en-projet")).toHaveLength(0);
    expect(GAMES.filter((g) => g.placeholder).map((g) => g.slug)).toEqual(["ricochet"]);
  });

  it("range Lumiraw dans les outils, les jeux de voitures et les jeux de tir par deux : l'accueil tient en 6 éléments", () => {
    expect(GAME_FOLDERS.map((f) => f.nom)).toEqual(["Outils", "Jeux de voitures", "Jeux de tir"]);
    expect(GAMES.filter((g) => g.dossier === "outils").map((g) => g.slug)).toEqual(["lumiraw"]);
    expect(GAMES.filter((g) => g.dossier === "jeux-de-voitures").map((g) => g.slug)).toEqual(["ghostline", "nordlys"]);
    expect(GAMES.filter((g) => g.dossier === "jeux-de-tir").map((g) => g.slug)).toEqual(["tuer-hier", "ricochet"]);
    expect(GAMES.filter((g) => !g.dossier).length + GAME_FOLDERS.length).toBeLessThanOrEqual(6);
  });

  it("renvoie undefined pour un slug inconnu", () => {
    expect(getGame("inconnu")).toBeUndefined();
  });
});
