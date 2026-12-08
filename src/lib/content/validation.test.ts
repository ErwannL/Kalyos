import { describe, expect, it } from "vitest";
import { gameSchema, pageSchema } from "./validation";

const game = {
  id: "",
  slug: "mon-jeu-2",
  name: "Mon jeu",
  pitch: "Une accroche.",
  description: "",
  status: "en-cours",
  genre: "Idle",
  accentColor: "#8AB4FF",
  externalUrl: "",
  coverMediaId: "",
  placeholder: null,
  published: "on",
};

describe("gameSchema", () => {
  it("accepte un jeu valide et normalise les champs vides", () => {
    const r = gameSchema.parse(game);
    expect(r).toMatchObject({ id: null, externalUrl: null, coverMediaId: null, accentColor: "#8ab4ff" });
    expect(r.published).toBe(true);
    expect(r.placeholder).toBe(false);
  });

  it.each(["Mon Jeu", "mon_jeu", "mon jeu", "é", "", "../x", "a/b"])("refuse le slug %j", (slug) => {
    expect(gameSchema.safeParse({ ...game, slug }).success).toBe(false);
  });

  it.each(["red", "#fff", "#12345", "#gggggg", "8ab4ff", "#8ab4ff00"])("refuse la couleur %j", (accentColor) => {
    expect(gameSchema.safeParse({ ...game, accentColor }).success).toBe(false);
  });

  it("n'accepte que des URL https", () => {
    expect(gameSchema.parse({ ...game, externalUrl: "https://ascendrya.com" }).externalUrl).toBe("https://ascendrya.com");
    for (const externalUrl of ["http://x.fr", "javascript:alert(1)", "ftp://x.fr", "ascendrya.com", "https://"]) {
      expect(gameSchema.safeParse({ ...game, externalUrl }).success).toBe(false);
    }
  });

  it("refuse un statut inconnu et un nom vide", () => {
    expect(gameSchema.safeParse({ ...game, status: "termine" }).success).toBe(false);
    expect(gameSchema.safeParse({ ...game, name: "  " }).success).toBe(false);
  });
});

describe("pageSchema", () => {
  const page = { id: "", slug: "a-propos", title: "À propos", body: "# Texte", published: "on" };
  it("accepte une page valide", () => {
    expect(pageSchema.parse(page)).toMatchObject({ slug: "a-propos", published: true });
  });
  it("refuse un slug invalide ou réservé", () => {
    expect(pageSchema.safeParse({ ...page, slug: "A Propos" }).success).toBe(false);
    for (const slug of ["admin", "jeux", "media", "api"]) {
      expect(pageSchema.safeParse({ ...page, slug }).success).toBe(false);
    }
  });
});
