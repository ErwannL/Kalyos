import { describe, expect, it } from "vitest";
import { externalGameUrl, gameShortcut, playAction } from "./game-links";

describe("externalGameUrl", () => {
  it("garde une URL http(s) valide", () => {
    expect(externalGameUrl("https://ascendrya.com")).toBe("https://ascendrya.com/");
    expect(externalGameUrl("https://games.unicorn-geological.ts.net:8443")).toBe("https://games.unicorn-geological.ts.net:8443/");
  });

  it("écarte le vide et les schémas dangereux", () => {
    for (const v of [null, undefined, "", "  ", "javascript:alert(1)", "ftp://x.fr", "ascendrya.com", "https://u:p@x.fr"]) {
      expect(externalGameUrl(v), String(v)).toBeNull();
    }
  });
});

describe("gameShortcut (/<slug>)", () => {
  const site = "https://kalyos.example";

  it("mène au site du jeu", () => {
    expect(gameShortcut("ascendrya", "https://ascendrya.com", site)).toBe("https://ascendrya.com/");
    expect(gameShortcut("ghostline", "https://kalyos.example/ghostline-2/", site)).toBe("https://kalyos.example/ghostline-2/");
  });

  it("jeu inconnu ou sans site : pas de page", () => {
    expect(gameShortcut("inconnu", undefined, site)).toBeNull();
    expect(gameShortcut("projet-3", null, site)).toBeNull();
  });

  it("jeu de cette adresse mais pas installé : pas de boucle", () => {
    for (const url of ["https://kalyos.example/ghostline", "https://kalyos.example/ghostline/"]) expect(gameShortcut("ghostline", url, site)).toBeNull();
  });
});

describe("playAction (bouton d'une fiche)", () => {
  it("suit le mode connu : le navigateur passe avant le téléchargement", () => {
    expect(playAction(["navigateur", "telechargement"], "en-cours")).toBe("play");
    expect(playAction(["telechargement"], "sorti")).toBe("download");
    expect(playAction([], "sorti")).toBe("site");
  });

  it("jeu non décrit : « Jouer » seulement s'il est sorti", () => {
    expect(playAction(undefined, "sorti")).toBe("play");
    expect(playAction(undefined, "en-cours")).toBe("site");
    expect(playAction(undefined, "en-projet")).toBe("site");
  });
});
