// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/db/test-db";
import { locCharacters, locFiles, locGlossary, locProjects } from "@/db/schema";
import { DrizzleSeriesMemoryStore } from "./db-store";
import { SeriesMemoryService } from "./series-memory/memory";

let db: Awaited<ReturnType<typeof createTestDb>>;
let store: DrizzleSeriesMemoryStore;

beforeEach(async () => {
  db = await createTestDb();
  store = new DrizzleSeriesMemoryStore(db);
  await store.upsertSeries({ id: "a", name: "Série A", sourceLang: "en" });
  await store.upsertSeries({ id: "b", name: "Série B" });
});

describe("DrizzleSeriesMemoryStore", () => {
  it("séries : upsert, lecture, liste, mise à jour sans perdre la langue cible", async () => {
    expect(await store.getSeries("a")).toEqual({ id: "a", name: "Série A", sourceLang: "en" });
    await db.update(locProjects).set({ targetLang: "de" }).where(eq(locProjects.id, "a"));
    await store.upsertSeries({ id: "a", name: "Renommée", description: "d" });
    expect((await db.select().from(locProjects).where(eq(locProjects.id, "a")))[0]!.targetLang).toBe("de");
    expect(await store.getSeries("a")).toEqual({ id: "a", name: "Renommée", description: "d" });
    expect((await store.listSeries()).map((s) => s.id)).toEqual(["a", "b"]);
    expect(await store.getSeries("zz")).toBeUndefined();
  });

  it("personnages : tous les champs font l'aller-retour, isolés par série", async () => {
    const c = await store.upsertCharacter({
      seriesId: "a",
      sourceName: "Kira",
      names: { fr: "Kira" },
      aliases: ["Captain"],
      gender: "female",
      pronouns: "elle",
      register: "tutoiement",
      verbalTics: ["Eh bien"],
      notes: "chef",
    });
    expect(await store.listCharacters("a")).toEqual([c]);
    expect(await store.listCharacters("b")).toEqual([]);
    expect(await store.deleteCharacter("b", c.id)).toBe(false);
    expect(await store.deleteCharacter("a", c.id)).toBe(true);
  });

  it("glossaire : un terme est unique par série sans tenir compte de la casse (mise à jour, id conservé)", async () => {
    const first = await store.upsertGlossaryEntry({ seriesId: "a", sourceTerm: "Mana", translations: { fr: "Mana" } });
    const second = await store.upsertGlossaryEntry({
      seriesId: "a",
      sourceTerm: "  mana ",
      translations: { fr: "Essence" },
      locked: true,
      avoid: { fr: ["Mana"] },
      category: "technique",
    });
    expect(second.id).toBe(first.id);
    const list = await store.listGlossary("a");
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ translations: { fr: "Essence" }, locked: true, avoid: { fr: ["Mana"] }, category: "technique" });
    // Même terme dans une autre série : distinct.
    await store.upsertGlossaryEntry({ seriesId: "b", sourceTerm: "Mana", translations: { fr: "Mana" } });
    expect(await store.listGlossary("b")).toHaveLength(1);
    expect(await store.deleteGlossaryEntry("b", first.id)).toBe(false);
    expect(await store.deleteGlossaryEntry("a", first.id)).toBe(true);
  });

  it("expressions : aller-retour et suppression", async () => {
    const e = await store.upsertExpression({ seriesId: "a", source: "Let's go", renderings: { fr: "On y va" }, examples: ["Let's go!"] });
    expect(await store.listExpressions("a")).toEqual([e]);
    expect(await store.deleteExpression("a", e.id)).toBe(true);
    expect(await store.listExpressions("a")).toEqual([]);
  });

  it("refuse une série inconnue et un id appartenant à une autre série", async () => {
    await expect(store.upsertGlossaryEntry({ seriesId: "nope", sourceTerm: "x", translations: { fr: "y" } })).rejects.toThrow(/Série inconnue/);
    const c = await store.upsertCharacter({ seriesId: "a", sourceName: "X" });
    await expect(store.upsertCharacter({ id: c.id, seriesId: "b", sourceName: "X" })).rejects.toThrow(/autre série/);
  });

  it("valide les entrées (zod)", async () => {
    await expect(store.upsertGlossaryEntry({ seriesId: "a", sourceTerm: " ", translations: {} })).rejects.toThrow();
  });

  it("suppression d'une série : cascade sur toute sa mémoire et ses fichiers", async () => {
    await store.upsertCharacter({ seriesId: "a", sourceName: "X" });
    await store.upsertGlossaryEntry({ seriesId: "a", sourceTerm: "t", translations: { fr: "u" } });
    await db.insert(locFiles).values({ id: "f", projectId: "a", format: "csv", name: "n.csv", targetLang: "fr", content: "", createdAt: new Date() });
    expect(await store.deleteSeries("a")).toBe(true);
    expect(await db.select().from(locCharacters).where(eq(locCharacters.projectId, "a"))).toEqual([]);
    expect(await db.select().from(locGlossary)).toEqual([]);
    expect(await db.select().from(locFiles)).toEqual([]);
    expect(await store.deleteSeries("a")).toBe(false);
  });

  it("le service de rappel fonctionne sur ce store (personnages, termes verrouillés d'abord)", async () => {
    await store.upsertCharacter({ seriesId: "a", sourceName: "Kira", names: { fr: "Kira" }, gender: "female" });
    await store.upsertGlossaryEntry({ seriesId: "a", sourceTerm: "Mana", translations: { fr: "Essence" }, locked: true });
    await store.upsertGlossaryEntry({ seriesId: "a", sourceTerm: "Gate", translations: { fr: "Portail" } });
    const memory = new SeriesMemoryService({ store, seriesId: "a" });
    const recall = await memory.recall({ targetLang: "fr", texts: ["Kira opens the Gate with Mana", "Rien"] });
    expect(recall.map((r) => r.source)).toEqual(["Mana", "Kira", "Gate"]);
    expect(recall[1]!.note).toContain("genre : female");
    expect(await memory.recall({ targetLang: "fr", texts: ["Nothing here"] })).toEqual([]);
  });
});
