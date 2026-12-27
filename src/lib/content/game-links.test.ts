import { describe, expect, it, vi } from "vitest";
import { externalGameUrl, gameShortcut, legacyGameRedirect } from "./game-links";

const SITES: Record<string, string | null> = {
  ascendrya: "https://ascendrya.com",
  lumiraw: "https://kalyos.unicorn-geological.ts.net/lumiraw/",
  "projet-3": null,
};
const find = async (slug: string) => SITES[slug];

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

describe("legacyGameRedirect (anciennes URL /jeux)", () => {
  it("/jeux/<slug> renvoie vers le site du projet, dans les deux langues", async () => {
    expect(await legacyGameRedirect("fr", ["ascendrya"], find)).toBe("https://ascendrya.com/");
    expect(await legacyGameRedirect("en", ["lumiraw"], find)).toBe("https://kalyos.unicorn-geological.ts.net/lumiraw/");
  });

  it("sans site, slug inconnu ou liste /jeux : accueil de la langue", async () => {
    for (const lang of ["fr", "en"] as const) {
      const home = lang === "fr" ? "/" : "/en";
      expect(await legacyGameRedirect(lang, undefined, find)).toBe(home);
      expect(await legacyGameRedirect(lang, [], find)).toBe(home);
      expect(await legacyGameRedirect(lang, ["projet-3"], find)).toBe(home);
      expect(await legacyGameRedirect(lang, ["inconnu"], find)).toBe(home);
      expect(await legacyGameRedirect(lang, ["ascendrya", "x"], find)).toBe(home);
    }
  });

  it("slug invalide : pas de lecture en base ; erreur de lecture : accueil", async () => {
    const spy = vi.fn(find);
    expect(await legacyGameRedirect("fr", ["../admin"], spy)).toBe("/");
    expect(spy).not.toHaveBeenCalled();
    expect(await legacyGameRedirect("fr", ["ascendrya"], () => Promise.reject(new Error("base")))).toBe("/");
  });
});
