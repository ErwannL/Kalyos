// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseHistoryParams } from "./filters";

describe("parseHistoryParams", () => {
  it("sans paramètre : aucun filtre, page 1", () => {
    const r = parseHistoryParams({});
    expect(r.filters).toEqual({});
    expect(r.page).toBe(1);
    expect(r.raw).toEqual({ auteur: "", ressource: "", q: "", action: "", du: "", au: "" });
  });

  it("accepte des valeurs valides", () => {
    const r = parseHistoryParams({ auteur: "u1", ressource: "page", q: " studio ", action: "update", page: "3" });
    expect(r.filters).toEqual({ actorId: "u1", resourceType: "page", resourceQuery: "studio", action: "update" });
    expect(r.page).toBe(3);
    expect(parseHistoryParams({ auteur: "system" }).filters.actorId).toBe("system");
  });

  it("ignore les valeurs invalides sans lever d'erreur", () => {
    const r = parseHistoryParams({ ressource: "inconnue", action: "boom", page: "abc", du: "hier", au: "2026-02-31", q: "x".repeat(500), auteur: "" });
    expect(r.filters).toEqual({});
    expect(r.page).toBe(1);
    expect(parseHistoryParams({ page: "-4" }).page).toBe(1);
    expect(parseHistoryParams({ page: "1.5" }).page).toBe(1);
  });

  it("prend la première valeur d'un paramètre répété", () => {
    expect(parseHistoryParams({ ressource: ["game", "page"] }).filters.resourceType).toBe("game");
  });

  it("interprète les dates en UTC, `to` est le lendemain à 0 h (exclu)", () => {
    const r = parseHistoryParams({ du: "2026-12-09", au: "2026-12-10" });
    expect(r.filters.from?.toISOString()).toBe("2026-12-09T00:00:00.000Z");
    expect(r.filters.to?.toISOString()).toBe("2026-12-11T00:00:00.000Z");
    expect(r.raw.du).toBe("2026-12-09");
    expect(r.raw.au).toBe("2026-12-10");
    expect(parseHistoryParams({ au: "2026-12-31" }).filters.to?.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
