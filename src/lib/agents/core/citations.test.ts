import { describe, expect, it } from "vitest";
import { shownSources } from "./citations";
import type { ToolSource } from "./types";

const page: ToolSource = { kind: "page", title: "Aide", url: "/aide" };
const game = (name: string): ToolSource => ({ kind: "game", title: name, url: null, citedBy: [name] });
const github: ToolSource = { kind: "github", title: "Lumiraw sur GitHub", url: "https://github.com/x/lumiraw", citedBy: ["https://github.com/x/lumiraw"] };

describe("shownSources", () => {
  it("garde les sources sans condition et celles que la réponse cite, sans tenir compte des accents ni de la casse", () => {
    const shown = shownSources([page, game("Étoile Noire"), game("Ghostline"), github], "Jouez à ETOILE NOIRE.");
    expect(shown).toEqual([
      { kind: "page", title: "Aide", url: "/aide" },
      { kind: "game", title: "Étoile Noire", url: null },
    ]);
  });
  it("aucune citée : toutes restent, sauf GitHub", () => {
    expect(shownSources([game("Lumiraw"), game("Ghostline"), github], "Le studio a deux projets.").map((s) => s.title)).toEqual(["Lumiraw", "Ghostline"]);
  });
  it("le lien GitHub sort s'il est donné", () => {
    expect(shownSources([game("Lumiraw"), github], "Lumiraw : https://github.com/x/lumiraw").map((s) => s.kind)).toEqual(["game", "github"]);
  });
  it("`citedBy` ne part jamais au navigateur", () => {
    expect(JSON.stringify(shownSources([game("Lumiraw"), github], "https://github.com/x/lumiraw"))).not.toContain("citedBy");
  });
});
