// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { adminHistory, games, pages, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { savePage } from "@/lib/content/pages";
import { pageSchema } from "@/lib/content/validation";
import * as history from "./index";
import { MAX_TEXT, TRUNCATED, diffSnapshots, getHistoryEntry, listHistory, listHistoryActors, findHistoryResources, recordChange, sanitizeSnapshot, SYSTEM_ACTORS } from "./index";
import { historized } from "./track";
import { deleteReleaseWithHistory, saveGameWithHistory, upsertReleaseWithHistory } from "./content";

vi.mock("server-only", () => ({}));

let db: Awaited<ReturnType<typeof createTestDb>>;
const T0 = new Date("2026-12-07T10:00:00.000Z");
const akan = { id: "u-akan", name: "Akan" };
const erwann = { id: "u-erwann", name: "Erwann" };

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: akan.id, email: "akan@x.test", name: akan.name, passwordHash: "x", role: "editor", createdAt: T0 },
    { id: erwann.id, email: "erwann@x.test", name: erwann.name, passwordHash: "x", role: "owner", createdAt: T0 },
  ]);
});

const ref = { type: "game" as const, id: "g1", label: "Ascendrya" };

describe("recordChange : entrée complète", () => {
  it("écrit qui, quoi, quand, avant et après (seulement les champs modifiés)", async () => {
    const id = await recordChange(
      db,
      { actor: akan, action: "update", resource: ref, before: { name: "Ascendrya", pitch: "a", status: "en-cours" }, after: { name: "Ascendrya", pitch: "b", status: "en-cours" } },
      T0,
    );
    const e = await getHistoryEntry(db, id!);
    expect(e).toMatchObject({
      actorId: "u-akan",
      actorName: "Akan",
      via: "admin",
      action: "update",
      resourceType: "game",
      resourceId: "g1",
      resourceLabel: "Ascendrya",
      before: { pitch: "a" },
      after: { pitch: "b" },
      createdAt: T0,
    });
  });

  it("n'écrit rien pour une mise à jour sans changement (updatedAt ignoré)", async () => {
    const id = await recordChange(db, { actor: akan, action: "update", resource: ref, before: { a: 1, updatedAt: "x" }, after: { a: 1, updatedAt: "y" } });
    expect(id).toBeNull();
    expect(await db.select().from(adminHistory)).toHaveLength(0);
  });

  it("création : instantané complet après ; suppression : instantané complet avant", async () => {
    await recordChange(db, { actor: akan, action: "create", resource: ref, after: { name: "A", pitch: "p" } });
    await recordChange(db, { actor: akan, action: "delete", resource: ref, before: { name: "A", pitch: "p" } });
    const { items } = await listHistory(db);
    expect(items.map((i) => [i.action, i.before, i.after])).toEqual(
      expect.arrayContaining([
        ["create", null, { name: "A", pitch: "p" }],
        ["delete", { name: "A", pitch: "p" }, null],
      ]),
    );
  });

  it("refuse une action, une ressource ou un canal inconnus, et un auteur sans nom", async () => {
    await expect(recordChange(db, { actor: akan, action: "hack" as never, resource: ref })).rejects.toThrow();
    await expect(recordChange(db, { actor: akan, action: "create", resource: { ...ref, type: "nope" as never } })).rejects.toThrow();
    await expect(recordChange(db, { actor: akan, via: "telepathie" as never, action: "create", resource: ref })).rejects.toThrow();
    await expect(recordChange(db, { actor: { id: "x", name: "  " }, action: "create", resource: ref })).rejects.toThrow();
  });
});

describe("données jamais journalisées", () => {
  it("retire mots de passe, jetons, clés et e-mails, à tous les niveaux", () => {
    const s = sanitizeSnapshot({
      name: "Akan",
      passwordHash: "argon2…",
      password: "p",
      email: "a@b.c",
      token: "t",
      ingestKey: "k",
      nested: { apiKey: "k", ok: 1 },
      when: new Date("2026-01-01T00:00:00.000Z"),
    });
    expect(s).toEqual({ name: "Akan", nested: { ok: 1 }, when: "2026-01-01T00:00:00.000Z" });
  });

  it("tronque les textes trop longs", () => {
    const s = sanitizeSnapshot({ body: "x".repeat(MAX_TEXT + 50) });
    expect((s.body as string).length).toBe(MAX_TEXT + TRUNCATED.length);
    expect((s.body as string).endsWith(TRUNCATED)).toBe(true);
  });

  it("diffSnapshots ne garde que les clés qui changent, y compris ajoutées ou retirées", () => {
    expect(diffSnapshots({ a: 1, b: 2, c: 3 }, { a: 1, b: 5, d: 4 })).toEqual({ before: { b: 2, c: 3, d: null }, after: { b: 5, c: null, d: 4 } });
  });
});

describe("journal en ajout seul", () => {
  beforeEach(async () => {
    await recordChange(db, { actor: akan, action: "create", resource: ref, after: { name: "A" } }, T0);
  });

  it("la base refuse UPDATE et DELETE, y compris en SQL brut", async () => {
    await expect(db.update(adminHistory).set({ actorName: "Quelqu'un d'autre" })).rejects.toThrow();
    await expect(db.delete(adminHistory)).rejects.toThrow();
    await expect(db.run(sql`UPDATE admin_history SET after = NULL`)).rejects.toThrow();
    await expect(db.run(sql`DELETE FROM admin_history`)).rejects.toThrow();
    const [row] = await db.select().from(adminHistory);
    expect(row).toMatchObject({ actorName: "Akan", after: JSON.stringify({ name: "A" }) });
  });

  it("la suppression du compte de l'auteur ne touche pas l'entrée (nom figé, pas de clé étrangère)", async () => {
    await db.delete(users).where(eq(users.id, akan.id));
    const [row] = await db.select().from(adminHistory);
    expect(row).toMatchObject({ actorId: "u-akan", actorName: "Akan" });
  });

  it("le module n'exporte aucune fonction de modification ou de suppression", () => {
    const names = Object.keys(history);
    expect(names.filter((n) => /update|delete|remove|purge|edit|clear/i.test(n))).toEqual([]);
  });
});

describe("historized : écriture et entrée dans la même transaction", () => {
  const input = (o: Record<string, unknown> = {}) => pageSchema.parse({ slug: "faq", title: "FAQ", body: "corps", ...o });

  it("création puis mise à jour d'une page : deux entrées complètes", async () => {
    const { page } = await historized(db, { actor: akan, type: "page", id: (r: Awaited<ReturnType<typeof savePage>>) => r.page.id }, (tx) => savePage(tx, input()));
    await historized(db, { actor: erwann, type: "page", id: page.id }, (tx) => savePage(tx, input({ id: page.id, title: "Questions" })));
    const { items } = await listHistory(db, { resourceId: page.id });
    expect(items).toHaveLength(2);
    const upd = items.find((i) => i.action === "update")!;
    expect(upd).toMatchObject({ actorName: "Erwann", resourceType: "page", resourceLabel: "faq", before: { title: "FAQ" }, after: { title: "Questions" } });
    const crt = items.find((i) => i.action === "create")!;
    expect(crt).toMatchObject({ actorName: "Akan", before: null, after: { slug: "faq", title: "FAQ", body: "corps", published: false } });
  });

  it("si l'entrée ne peut pas être écrite, l'écriture est annulée", async () => {
    await expect(
      historized(db, { actor: { id: "x", name: "" }, type: "page", id: (r: Awaited<ReturnType<typeof savePage>>) => r.page.id }, (tx) => savePage(tx, input())),
    ).rejects.toThrow();
    expect(await db.select().from(pages)).toHaveLength(0);
  });

  it("si l'écriture échoue, aucune entrée", async () => {
    await expect(
      historized(db, { actor: akan, type: "page", id: "inexistante" }, async () => {
        throw new Error("boum");
      }),
    ).rejects.toThrow("boum");
    expect(await db.select().from(adminHistory)).toHaveLength(0);
  });

  it("un jeu dont le repo GitHub change produit aussi une entrée « github_link »", async () => {
    const base = { slug: "asc", name: "Ascendrya", pitch: "p", status: "en-cours", genre: "idle", accentColor: "#112233" };
    const { game } = await saveGameWithHistory(db, akan, (await import("@/lib/content/validation")).gameSchema.parse(base));
    await saveGameWithHistory(db, erwann, (await import("@/lib/content/validation")).gameSchema.parse({ ...base, id: game.id, githubRepo: "ErwannL/idleproject" }));
    const links = await listHistory(db, { resourceType: "github_link" });
    expect(links.items).toHaveLength(1);
    expect(links.items[0]).toMatchObject({ actorName: "Erwann", action: "create", resourceId: game.id, after: { githubRepo: "ErwannL/idleproject" } });
    const gameEntries = await listHistory(db, { resourceType: "game" });
    expect(gameEntries.items.map((i) => i.action).sort()).toEqual(["create", "update"]);
  });
});

describe("releases (webhook GitHub)", () => {
  it("création, mise à jour, suppression : journalisées au nom de GitHub, rien si identique", async () => {
    await db.insert(games).values({ id: "g1", slug: "asc", name: "Ascendrya", pitch: "p", status: "en-cours", genre: "idle", accentColor: "#112233", updatedAt: T0 });
    const v = { githubReleaseId: 42, tag: "v1.2", name: "1.2", bodyMarkdown: "notes", htmlUrl: "https://github.com/x/y/releases/v1.2", publishedAt: T0, prerelease: false };
    const ctx = { actor: SYSTEM_ACTORS.github, via: "webhook" as const };
    await upsertReleaseWithHistory(db, ctx, "g1", v);
    await upsertReleaseWithHistory(db, ctx, "g1", v);
    await upsertReleaseWithHistory(db, ctx, "g1", { ...v, name: "1.2 (corrigée)" });
    expect(await deleteReleaseWithHistory(db, ctx, "g1", 42)).toBe(1);
    const { items } = await listHistory(db, { resourceType: "release" });
    expect(items.map((i) => i.action).sort()).toEqual(["create", "delete", "update"]);
    expect(items.every((i) => i.actorId === null && i.actorName === "GitHub (webhook)" && i.via === "webhook" && i.resourceLabel === "Ascendrya v1.2")).toBe(true);
    expect(items.find((i) => i.action === "update")).toMatchObject({ before: { name: "1.2" }, after: { name: "1.2 (corrigée)" } });
  });
});

describe("lecture et filtres", () => {
  beforeEach(async () => {
    const day = (d: number) => new Date(T0.getTime() + d * 86_400_000);
    await recordChange(db, { actor: akan, action: "update", resource: { type: "media", id: "m1", label: "banniere-ascendrya.png" }, before: { alt: "a" }, after: { alt: "b" } }, day(0));
    await recordChange(db, { actor: erwann, action: "create", resource: { type: "page", id: "p1", label: "faq" }, after: { title: "FAQ" } }, day(1));
    await recordChange(db, { actor: akan, action: "publish", resource: { type: "game", id: "g1", label: "Ascendrya" }, before: { published: false }, after: { published: true } }, day(2));
    await recordChange(db, { actor: SYSTEM_ACTORS.github, via: "webhook", action: "create", resource: { type: "release", id: "r1", label: "Ascendrya v1.3" }, after: { tag: "v1.3" } }, day(3));
  });

  it("par auteur (id, nom partiel sans casse, système)", async () => {
    expect((await listHistory(db, { actorId: "u-akan" })).total).toBe(2);
    expect((await listHistory(db, { actorName: "aka" })).total).toBe(2);
    expect((await listHistory(db, { actorId: "system" })).items.map((i) => i.resourceId)).toEqual(["r1"]);
  });

  it("par ressource (type, id, libellé partiel) et par action / canal", async () => {
    expect((await listHistory(db, { resourceType: "page" })).items.map((i) => i.resourceId)).toEqual(["p1"]);
    expect((await listHistory(db, { resourceId: "g1" })).total).toBe(1);
    expect((await listHistory(db, { resourceQuery: "ASCENDRYA" })).total).toBe(3);
    expect((await listHistory(db, { resourceQuery: "%" })).total).toBe(0);
    expect((await listHistory(db, { action: "publish" })).total).toBe(1);
    expect((await listHistory(db, { via: "webhook" })).total).toBe(1);
  });

  it("par période (début inclus, fin exclue), du plus récent au plus ancien, paginé", async () => {
    const r = await listHistory(db, { from: new Date("2026-12-08T00:00:00Z"), to: new Date("2026-12-10T00:00:00Z") });
    expect(r.items.map((i) => i.resourceId)).toEqual(["g1", "p1"]);
    const p1 = await listHistory(db, {}, 1, 3);
    const p2 = await listHistory(db, {}, 2, 3);
    expect([p1.pages, p1.items.length, p2.items.length]).toEqual([2, 3, 1]);
    expect(p1.items[0]!.resourceId).toBe("r1");
  });

  it("auteurs et ressources connus", async () => {
    expect(await listHistoryActors(db)).toEqual(
      expect.arrayContaining([
        { id: "u-akan", name: "Akan" },
        { id: "u-erwann", name: "Erwann" },
        { id: null, name: "GitHub (webhook)" },
      ]),
    );
    expect(await findHistoryResources(db, "banniere")).toEqual([{ type: "media", id: "m1", label: "banniere-ascendrya.png" }]);
  });
});
