import { describe, expect, it, vi } from "vitest";
import { externalGameUrl, legacyGameRedirect } from "./game-links";

const SITES: Record<string, string | null> = {
  ascendrya: "https://ascendrya.com",
  lumiraw: "https://games.unicorn-geological.ts.net:8443",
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

describe("legacyGameRedirect (anciennes URL /jeux)", () => {
  it("/jeux/<slug> renvoie vers le site du projet, dans les deux langues", async () => {
    expect(await legacyGameRedirect("fr", ["ascendrya"], find)).toBe("https://ascendrya.com/");
    expect(await legacyGameRedirect("en", ["lumiraw"], find)).toBe("https://games.unicorn-geological.ts.net:8443/");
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
