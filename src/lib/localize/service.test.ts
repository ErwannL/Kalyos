// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { users } from "@/db/schema";
import { DrizzleSeriesMemoryStore } from "./db-store";
import { FakeTranslator } from "./fake-translator";
import {
  createProject,
  estimateTranslation,
  exportFileContent,
  importFile,
  listEntries,
  stateCounts,
  translateEntries,
  updateEntry,
  ImportError,
} from "./service";
import { QuotaExceededError, assertQuota, dailyTokenLimit, dayKey, recordUsage, tokensUsedToday } from "./usage";
import type { Translator } from "./translator";

vi.mock("server-only", () => ({}));

let db: Awaited<ReturnType<typeof createTestDb>>;
let projectId: string;
const enc = (s: string) => new TextEncoder().encode(s);
const CSV = '﻿Key,SourceString\r\nA,"Open the Mana gate"\r\nB,"Hello {0}, <b>friend</>"\r\nC,Plain\r\n';

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "u1", email: "a@b.c", name: "A", passwordHash: "x", role: "editor", createdAt: new Date() });
  projectId = await createProject(db, { name: "Jeu", sourceLang: "en", targetLang: "fr", gameId: null, description: null });
  const store = new DrizzleSeriesMemoryStore(db);
  await store.upsertGlossaryEntry({ seriesId: projectId, sourceTerm: "Mana", translations: { fr: "Essence" }, locked: true, avoid: { fr: ["Mana"] } });
});

const upload = (text = CSV) => importFile(db, { projectId, filename: "Game.csv", bytes: enc(text), userId: "u1" });

describe("import / édition / export", () => {
  it("import puis export sans modification : octet pour octet", async () => {
    const { fileId, entries } = await upload();
    expect(entries).toBe(3);
    const out = await exportFileContent(db, fileId);
    expect(new TextEncoder().encode(out.content)).toEqual(enc(CSV));
  });

  it("édition manuelle : l'export ne change que la cible modifiée", async () => {
    const { fileId } = await upload();
    const { rows } = await listEntries(db, fileId);
    await updateEntry(db, rows[2]!.id, { target: "Simple, ok", state: "relu", notes: "vérifié" });
    const out = await exportFileContent(db, fileId);
    expect(out.content).toBe('﻿Key,SourceString,fr\r\nA,"Open the Mana gate",\r\nB,"Hello {0}, <b>friend</>",\r\nC,Plain,"Simple, ok"\r\n');
    expect((await listEntries(db, fileId, { state: "relu" })).rows).toHaveLength(1);
    expect((await listEntries(db, fileId, { q: "mana" })).total).toBe(1);
    expect(await stateCounts(db, fileId)).toEqual({ "à-traduire": 2, "traduit-ia": 0, relu: 1 });
  });

  it("une traduction déjà présente est importée « relu »", async () => {
    const { fileId } = await upload("Key,SourceString,fr\nA,Hi,Salut\nB,Yo,\n");
    const { rows } = await listEntries(db, fileId);
    expect(rows.map((r) => [r.target, r.state])).toEqual([["Salut", "relu"], ["", "à-traduire"]]);
  });

  it("refuse un fichier invalide", async () => {
    await expect(importFile(db, { projectId, filename: "x.csv", bytes: enc("rien"), userId: "u1" })).rejects.toBeInstanceOf(ImportError);
    await expect(importFile(db, { projectId, filename: "x.exe", bytes: enc(CSV), userId: "u1" })).rejects.toThrow(/Extension/);
  });
});

describe("quota", () => {
  it("limite par défaut 50 000, configurable ; décompte par jour UTC", async () => {
    expect(dailyTokenLimit({})).toBe(50_000);
    expect(dailyTokenLimit({ LOCALIZE_DAILY_TOKEN_LIMIT: "1200" })).toBe(1200);
    expect(dailyTokenLimit({ LOCALIZE_DAILY_TOKEN_LIMIT: "abc" })).toBe(50_000);
    const now = new Date("2026-12-09T10:00:00Z");
    await recordUsage(db, "u1", { inputTokens: 100, outputTokens: 50 }, now);
    await recordUsage(db, "u1", { inputTokens: 10, outputTokens: 5 }, now);
    expect(await tokensUsedToday(db, "u1", now)).toBe(165);
    expect(await tokensUsedToday(db, "u1", new Date("2026-12-10T00:00:00Z"))).toBe(0);
    expect(dayKey(now)).toBe("2026-12-09");
    await expect(assertQuota(db, "u1", 100, now, 200)).rejects.toBeInstanceOf(QuotaExceededError);
    await expect(assertQuota(db, "u1", 35, now, 200)).resolves.toBeUndefined();
  });

  it("quota dépassé : refus clair AVANT tout appel au traducteur", async () => {
    const { fileId } = await upload();
    vi.stubEnv("LOCALIZE_DAILY_TOKEN_LIMIT", "10");
    const translator: Translator = { translate: vi.fn() };
    await expect(translateEntries(db, { userId: "u1", fileId, translator })).rejects.toThrow(/Quota journalier d'IA dépassé/);
    expect(translator.translate).not.toHaveBeenCalled();
    expect((await listEntries(db, fileId, { state: "traduit-ia" })).total).toBe(0);
    vi.unstubAllEnvs();
  });

  it("quota déjà consommé par la journée : refus même pour une petite demande", async () => {
    const { fileId } = await upload();
    await recordUsage(db, "u1", { inputTokens: 49_990, outputTokens: 0 });
    const translator: Translator = { translate: vi.fn() };
    await expect(translateEntries(db, { userId: "u1", fileId, translator })).rejects.toBeInstanceOf(QuotaExceededError);
    expect(translator.translate).not.toHaveBeenCalled();
  });
});

describe("traduction", () => {
  it("estimation sans appel ; traduction : passe en traduit-ia, glossaire verrouillé respecté, usage décompté", async () => {
    const { fileId } = await upload();
    const est = await estimateTranslation(db, { userId: "u1", fileId });
    expect(est).toMatchObject({ entries: 3, skipped: 0, dailyLimit: 50_000, usedToday: 0 });
    expect(est.totalTokens).toBeGreaterThan(0);

    const r = await translateEntries(db, { userId: "u1", fileId, translator: new FakeTranslator() });
    expect(r).toMatchObject({ translated: 3, rejected: [] });
    const { rows } = await listEntries(db, fileId);
    expect(rows.every((x) => x.state === "traduit-ia")).toBe(true);
    expect(rows[0]!.target).toBe("[fr] Open the Essence gate");
    expect(rows[1]!.target).toBe("[fr] Hello {0}, <b>friend</>");
    expect(await tokensUsedToday(db, "u1")).toBe(60);
    // Plus rien à traduire en mode fichier.
    expect((await estimateTranslation(db, { userId: "u1", fileId })).entries).toBe(0);
  });

  it("sélection : seules les entrées choisies ; une entrée relue n'est jamais écrasée", async () => {
    const { fileId } = await upload();
    const { rows } = await listEntries(db, fileId);
    await updateEntry(db, rows[0]!.id, { target: "Ouvre la porte", state: "relu", notes: "" });
    const r = await translateEntries(db, { userId: "u1", fileId, entryIds: [rows[0]!.id, rows[1]!.id], translator: new FakeTranslator() });
    expect(r.translated).toBe(1);
    const after = await listEntries(db, fileId);
    expect(after.rows.map((x) => x.state)).toEqual(["relu", "traduit-ia", "à-traduire"]);
    expect(after.rows[0]!.target).toBe("Ouvre la porte");
  });

  it("cibles IA exportées dans le fichier ; entrées de placeholders altérés rejetées", async () => {
    const { fileId } = await upload();
    const translator: Translator = {
      translate: async (req) => ({
        items: [{ id: req.items[0]!.id, text: "ok" }],
        rejected: [{ id: req.items[1]!.id, reason: "Placeholders non préservés" }],
        warnings: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      }),
    };
    const r = await translateEntries(db, { userId: "u1", fileId, translator });
    expect(r.translated).toBe(1);
    expect(r.rejected).toEqual([{ id: expect.any(String), key: "B", reason: "Placeholders non préservés" }]);
    const { rows } = await listEntries(db, fileId);
    expect(rows.map((x) => x.state)).toEqual(["traduit-ia", "à-traduire", "à-traduire"]);
  });

  it("verrou optimiste : une entrée modifiée ou relue pendant l'appel n'est jamais écrasée, et est signalée", async () => {
    const { fileId } = await upload();
    const { rows } = await listEntries(db, fileId);
    const fake = new FakeTranslator();
    const translator: Translator = {
      translate: async (req) => {
        // Pendant l'appel : un humain relit la 1re entrée, édite la 2e (reste « à traduire »).
        await updateEntry(db, rows[0]!.id, { target: "Ouvre la porte", state: "relu", notes: "" });
        await updateEntry(db, rows[1]!.id, { target: "Salut {0}, <b>ami</>", state: "à-traduire", notes: "n" });
        return fake.translate(req);
      },
    };
    const r = await translateEntries(db, { userId: "u1", fileId, translator });
    expect(r.translated).toBe(1);
    expect(r.conflicts.map((c) => c.id).sort()).toEqual([rows[0]!.id, rows[1]!.id].sort());
    expect(r.conflicts).toHaveLength(2);
    const after = (await listEntries(db, fileId)).rows;
    expect(after[0]).toMatchObject({ state: "relu", target: "Ouvre la porte" });
    expect(after[1]).toMatchObject({ state: "à-traduire", target: "Salut {0}, <b>ami</>" });
    expect(after[2]!.state).toBe("traduit-ia");
  });

  it("sans édition concurrente : aucun conflit", async () => {
    const { fileId } = await upload();
    const r = await translateEntries(db, { userId: "u1", fileId, translator: new FakeTranslator() });
    expect(r).toMatchObject({ translated: 3, conflicts: [] });
  });
});
