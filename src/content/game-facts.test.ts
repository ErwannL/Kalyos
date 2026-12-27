import { describe, expect, it } from "vitest";
import { GAME_FACTS } from "./game-facts";
import { GAMES } from "./games";

describe("infos pratiques des jeux", () => {
  it.each(GAMES.filter((g) => !g.placeholder).map((g) => g.slug))("%s a les siennes", (slug) => {
    expect(Object.hasOwn(GAME_FACTS, slug), `ajouter « ${slug} » dans src/content/game-facts.ts`).toBe(true);
  });

  it.each(Object.entries(GAME_FACTS))("%s : textes complets et cohérents", (_slug, f) => {
    for (const text of [f.price, f.platforms, f.account, ...f.sections.flatMap((s) => [s.title, s.text]), ...(f.players ? [f.players.text] : [])]) expect(text.trim().length).toBeGreaterThan(3);
    if (f.players) expect(f.players.max).toBe(Math.max(1, f.players.sameScreen, f.players.online));
    if (f.free) expect(f.price).toBe("Gratuit.");
    // Titres différents : chaque section devient un document de l'assistant.
    expect(new Set(f.sections.map((s) => s.title)).size).toBe(f.sections.length);
  });
});
