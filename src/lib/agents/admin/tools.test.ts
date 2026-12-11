// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { auditLog, crashGroups, crashReports, games, media, pages, players, releases, subscriptions, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { listHistory, recordChange } from "@/lib/history";
import type { Principal, ToolContext } from "@/lib/agents/core/types";
import { daysOf, parisMidnight, resolvePeriod } from "./period";
import { getAuditLog } from "./tools/audit";
import { getStats } from "./tools/stats";
import { compareVersions, getCrashReports } from "./tools/crashes";
import { draftNews, unpublishContent, updateGameSheet } from "./tools/actions";
import { lookupPlayer, maskEmail } from "./tools/player";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let db: Awaited<ReturnType<typeof createTestDb>>;
// Jeudi 10 décembre 2026, 15 h à Paris (14 h UTC).
const NOW = new Date("2026-12-10T14:00:00.000Z");
const erwann: Principal = { kind: "staff", userId: "u-erwann", role: "owner", name: "Erwann" };
const akan: Principal = { kind: "staff", userId: "u-akan", role: "editor", name: "Akan" };
const ctx = (principal: Principal = erwann, confirmed = false): ToolContext => ({ db, principal, lang: "fr", now: NOW, confirmed });

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "u-erwann", email: "erwann@x.test", name: "Erwann", passwordHash: "x", role: "owner", createdAt: NOW },
    { id: "u-akan", email: "akan@x.test", name: "Akan", passwordHash: "x", role: "editor", createdAt: NOW },
  ]);
  await db.insert(games).values([
    { id: "g-asc", slug: "ascendrya", name: "Ascendrya", pitch: "Un idle", status: "en-cours", genre: "idle", accentColor: "#112233", published: true, updatedAt: NOW },
    { id: "g-rift", slug: "riftline", name: "Riftline", pitch: "Course", status: "en-projet", genre: "course", accentColor: "#445566", published: true, updatedAt: NOW },
  ]);
});

describe("périodes à l'heure de Paris", () => {
  it("hier, cette semaine (depuis lundi), 30 derniers jours", () => {
    const y = resolvePeriod({ period: "yesterday" }, NOW);
    expect(y.from!.toISOString()).toBe("2026-12-08T23:00:00.000Z");
    expect(y.to!.toISOString()).toBe("2026-12-09T23:00:00.000Z");
    expect(y.label).toBe("le 2026-12-09 (heure de Paris)");
    const w = resolvePeriod({ period: "this_week" }, NOW);
    expect(w.from!.toISOString()).toBe("2026-12-06T23:00:00.000Z"); // lundi 7 décembre, 0 h à Paris
    const m = resolvePeriod({ period: "last_30_days" }, NOW);
    expect(daysOf({ from: m.from!, to: m.to! })).toHaveLength(30);
  });

  it("heure d'été, dates explicites, dates invalides", () => {
    expect(parisMidnight(2026, 7, 14).toISOString()).toBe("2026-07-13T22:00:00.000Z");
    const p = resolvePeriod({ from: "2026-12-01", to: "2026-12-01" }, NOW);
    expect([p.from!.toISOString(), p.to!.toISOString()]).toEqual(["2026-11-30T23:00:00.000Z", "2026-12-01T23:00:00.000Z"]);
    expect(() => resolvePeriod({ from: "2026-02-31" }, NOW)).toThrow();
    expect(() => resolvePeriod({ from: "2026-12-05", to: "2026-12-01" }, NOW)).toThrow();
  });
});

describe("getAuditLog", () => {
  beforeEach(async () => {
    await db.insert(media).values([
      { id: "m-old", storageKey: "a".repeat(32) + ".png", filename: "ascendrya-ancienne.png", mime: "image/png", size: 1, alt: "a", createdAt: NOW },
      { id: "m-new", storageKey: "b".repeat(32) + ".png", filename: "banniere-hiver.png", mime: "image/png", size: 1, alt: "b", createdAt: NOW },
    ]);
    await recordChange(db, { actor: { id: "u-akan", name: "Akan" }, action: "update", resource: { type: "game", id: "g-asc", label: "Ascendrya" }, before: { coverMediaId: "m-old" }, after: { coverMediaId: "m-new" } }, new Date("2026-12-08T09:30:00Z"));
    await recordChange(db, { actor: { id: "u-akan", name: "Akan" }, action: "update", resource: { type: "page", id: "p1", label: "faq" }, before: { title: "FAQ" }, after: { title: "Questions" } }, new Date("2026-12-09T10:00:00Z"));
    await recordChange(db, { actor: { id: "u-erwann", name: "Erwann" }, action: "update", resource: { type: "game", id: "g-asc", label: "Ascendrya" }, before: { pitch: "a" }, after: { pitch: "b" } }, new Date("2026-12-01T10:00:00Z"));
    await recordChange(db, { actor: { id: null, name: "GitHub (webhook)" }, via: "webhook", action: "create", resource: { type: "release", id: "r1", label: "Ascendrya v1.3" }, after: { tag: "v1.3" } }, new Date("2026-12-09T08:00:00Z"));
  });

  it("« Quel admin a changé la bannière d'Ascendrya, et quand ? » : l'entrée exacte, avec les noms de fichiers", async () => {
    const r = await getAuditLog.run({ resource: "Ascendrya", field: "coverMediaId", limit: 10 }, ctx());
    const d = r.data as { matching: number; entries: Array<Record<string, unknown>> };
    expect(d.matching).toBe(1);
    expect(d.entries[0]).toMatchObject({
      author: "Akan",
      date: "2026-12-08T09:30:00.000Z",
      action: "update",
      resource: "Ascendrya",
      before: { coverMediaId: "ascendrya-ancienne.png (m-old)" },
      after: { coverMediaId: "banniere-hiver.png (m-new)" },
    });
    expect(r.sources![0]).toMatchObject({ kind: "audit", ref: (d.entries[0] as { entryId: string }).entryId });
    expect(r.sources![0]!.url).toMatch(/^\/admin\/historique\?/);
  });

  it("« Qu'a modifié Akan cette semaine ? » : seulement ses entrées depuis lundi", async () => {
    const r = await getAuditLog.run({ author: "akan", period: "this_week", limit: 10 }, ctx(akan));
    const d = r.data as { matching: number; period: string; entries: Array<{ resource: string }> };
    expect(d.matching).toBe(2);
    expect(d.entries.map((e) => e.resource)).toEqual(["faq", "Ascendrya"]);
    expect(d.period).toContain("2026-12-07");
  });

  it("recherche sans accents, système, aucun résultat", async () => {
    expect(((await getAuditLog.run({ resource: "BANNIÈRE", limit: 10 }, ctx())).data as { matching: number }).matching).toBe(0);
    const sys = (await getAuditLog.run({ author: "système", limit: 10 }, ctx())).data as { entries: Array<{ author: string }> };
    expect(sys.entries.map((e) => e.author)).toEqual(["GitHub (webhook)"]);
    const none = (await getAuditLog.run({ author: "Pierre", limit: 10 }, ctx())).data as { matching: number; note?: string };
    expect(none.matching).toBe(0);
    expect(none.note).toBeTruthy();
  });

  it("refuse un principal non staff (défense en profondeur)", async () => {
    await expect(getAuditLog.run({ limit: 5 }, ctx({ kind: "player", playerId: "p", displayName: "P" }))).rejects.toThrow("forbidden");
  });
});

describe("getStats", () => {
  beforeEach(async () => {
    const sub = (id: string, at: string, gameId: string | null, confirmed = true) => ({
      id,
      email: `${id}@x.test`,
      gameId,
      consentTextVersion: "v1",
      consentAt: new Date(at),
      confirmTokenHash: `c-${id}`,
      confirmedAt: confirmed ? new Date(at) : null,
      unsubscribeTokenHash: `u-${id}`,
      source: "site",
      createdAt: new Date(at),
    });
    await db.insert(subscriptions).values([
      sub("s1", "2026-12-09T08:00:00Z", "g-rift"), // hier à Paris
      sub("s2", "2026-12-09T22:30:00Z", "g-rift"), // 23 h 30 à Paris : encore hier
      sub("s3", "2026-12-09T23:30:00Z", "g-rift"), // 0 h 30 à Paris le 10 : aujourd'hui
      sub("s4", "2026-11-20T10:00:00Z", "g-asc"),
      sub("s5", "2026-12-09T10:00:00Z", null), // newsletter : pas une préinscription
      sub("s6", "2026-10-01T10:00:00Z", "g-rift"), // hors 30 jours
    ]);
  });

  it("préinscriptions hier et sur 30 jours, avec la période exacte et la série par jour", async () => {
    const y = (await getStats.run({ metric: "preregistrations", period: "yesterday" }, ctx())).data as { total: number; period: string };
    expect(y).toMatchObject({ total: 2, period: "le 2026-12-09 (heure de Paris)" });
    const m = await getStats.run({ metric: "preregistrations", period: "last_30_days" }, ctx());
    const d = m.data as { total: number; series: Array<{ day: string; value: number }>; ascendryaSite: { state: string } };
    expect(d.total).toBe(4);
    expect(d.series).toHaveLength(30);
    expect(d.series.find((s) => s.day === "2026-12-09")!.value).toBe(2);
    expect(d.ascendryaSite.state).toBe("not_configured");
    expect(m.card).toMatchObject({ type: "chart" });
    expect((m.card as unknown as { points: unknown[] }).points).toHaveLength(30);
  });

  it("par jeu, jeu inconnu, joueurs actifs", async () => {
    expect(((await getStats.run({ metric: "preregistrations", game: "riftline", period: "all" }, ctx())).data as { total: number }).total).toBe(4);
    const unknown = (await getStats.run({ metric: "preregistrations", game: "Zelda" }, ctx())).data as { found: boolean; knownGames: string[] };
    expect(unknown.found).toBe(false);
    expect(unknown.knownGames).toEqual(expect.arrayContaining(["Ascendrya", "Riftline"]));
    const a = (await getStats.run({ metric: "active_players" }, ctx())).data as Record<string, unknown>;
    expect(a).toMatchObject({ last24h: 0, last7Days: 0, last30Days: 0 });
  });

  it("aucune adresse e-mail dans le résultat", async () => {
    const r = await getStats.run({ metric: "preregistrations", period: "all" }, ctx());
    expect(JSON.stringify(r)).not.toContain("@x.test");
  });
});

describe("getCrashReports", () => {
  it("compare les versions naturellement", () => {
    expect(compareVersions("1.10", "1.9")).toBeGreaterThan(0);
    expect(compareVersions("v1.2", "1.2.0")).toBe(0);
    expect(compareVersions("1.2", "1.3")).toBeLessThan(0);
  });

  it("« Quels crashs sont apparus depuis la version 1.2 ? »", async () => {
    const t = new Date("2026-12-05T10:00:00Z");
    await db.insert(crashGroups).values([
      { id: "c-old", gameId: "g-asc", signature: "a", title: "Ancien crash", crashType: "Crash", firstSeenAt: t, lastSeenAt: t, count: 2 },
      { id: "c-new", gameId: "g-asc", signature: "b", title: "Crash au chargement", crashType: "Crash", firstSeenAt: t, lastSeenAt: t, count: 3 },
    ]);
    const rep = (id: string, groupId: string, v: string) => ({ id, groupId, gameId: "g-asc", appVersion: v, platform: "Win64", engineVersion: "5.5", receivedAt: t, archiveSize: 0 });
    await db.insert(crashReports).values([rep("r1", "c-old", "1.1"), rep("r2", "c-old", "1.2"), rep("r3", "c-new", "1.2"), rep("r4", "c-new", "1.3"), rep("r5", "c-new", "1.3")]);
    const r = await getCrashReports.run({ game: "ascendrya", sinceVersion: "1.2", limit: 10 }, ctx());
    const d = r.data as { matchingGroups: number; groups: Array<{ title: string; firstVersion: string; reports: number; versions: Record<string, number> }> };
    expect(d.matchingGroups).toBe(1);
    expect(d.groups[0]).toMatchObject({ title: "Crash au chargement", firstVersion: "1.2", reports: 3, versions: { "1.2": 1, "1.3": 2 } });
    expect(r.sources![0]!.url).toBe("/admin/crashs/c-new");
    const v11 = (await getCrashReports.run({ version: "1.1", limit: 10 }, ctx())).data as { groups: Array<{ title: string }> };
    expect(v11.groups.map((g) => g.title)).toEqual(["Ancien crash"]);
  });
});

describe("outils d'action : rien sans validation humaine, tout journalisé « via agent »", () => {
  beforeEach(async () => {
    await db.insert(releases).values({
      id: "rel13",
      gameId: "g-asc",
      githubReleaseId: 13,
      tag: "v1.3",
      name: "1.3",
      bodyMarkdown: "- Nouveau donjon\n- Corrections",
      htmlUrl: "https://github.com/ErwannL/idleproject/releases/tag/v1.3",
      publishedAt: new Date("2026-12-09T12:00:00Z"),
      createdAt: NOW,
    });
  });

  it("draftNews : la carte résume, l'exécution sans clic est refusée, avec clic une page NON publiée est créée", async () => {
    const card = await draftNews.summarize!({ release: "1.3" }, ctx(akan));
    expect(card.title).toBe("Créer un brouillon d'actualité");
    expect(card.lines.join(" ")).toContain("NON publiée");
    await expect(draftNews.run({ release: "1.3" }, ctx(akan, false))).rejects.toThrow("confirmation_required");
    expect(await db.select().from(pages)).toHaveLength(0);

    const r = await draftNews.run({ release: "1.3" }, ctx(akan, true));
    const [page] = await db.select().from(pages);
    expect(page).toMatchObject({ slug: "actu-ascendrya-1-3", published: false });
    expect(page!.body).toContain("Nouveau donjon");
    expect(r.data).toMatchObject({ ok: true, published: false });
    const [e] = (await listHistory(db, { resourceType: "page" })).items;
    expect(e).toMatchObject({ actorId: "u-akan", actorName: "Akan", via: "agent", action: "create" });
    // Deuxième brouillon : slug libre suivant.
    await draftNews.run({ release: "v1.3", game: "Ascendrya" }, ctx(akan, true));
    expect((await db.select().from(pages)).map((p) => p.slug).sort()).toEqual(["actu-ascendrya-1-3", "actu-ascendrya-1-3-2"]);
  });

  it("draftNews : release inconnue, rien n'est créé", async () => {
    const r = await draftNews.run({ release: "9.9" }, ctx(erwann, true));
    expect(r.data).toMatchObject({ ok: false });
    expect(await db.select().from(pages)).toHaveLength(0);
  });

  it("unpublishContent : dépublie un jeu après validation, journalisé au nom de l'admin", async () => {
    await expect(unpublishContent.run({ kind: "game", name: "Riftline" }, ctx(erwann, false))).rejects.toThrow("confirmation_required");
    expect((await db.select().from(games).where(eq(games.id, "g-rift")))[0]!.published).toBe(true);
    await unpublishContent.run({ kind: "game", name: "Riftline" }, ctx(erwann, true));
    expect((await db.select().from(games).where(eq(games.id, "g-rift")))[0]!.published).toBe(false);
    const [e] = (await listHistory(db, { resourceId: "g-rift" })).items;
    expect(e).toMatchObject({ actorName: "Erwann", via: "agent", action: "unpublish", before: { published: true }, after: { published: false } });
  });

  it("updateGameSheet : avant → après sur la carte, modification journalisée « via agent »", async () => {
    const card = await updateGameSheet.summarize!({ game: "Ascendrya", pitch: "Un idle RPG" }, ctx());
    expect(card.lines).toEqual(["pitch : « Un idle » → « Un idle RPG »"]);
    await expect(updateGameSheet.run({ game: "Ascendrya", pitch: "Un idle RPG" }, ctx())).rejects.toThrow("confirmation_required");
    await updateGameSheet.run({ game: "Ascendrya", pitch: "Un idle RPG" }, ctx(erwann, true));
    const [g] = await db.select().from(games).where(eq(games.id, "g-asc"));
    expect(g).toMatchObject({ pitch: "Un idle RPG", published: true });
    const [e] = (await listHistory(db, { resourceId: "g-asc" })).items;
    expect(e).toMatchObject({ via: "agent", action: "update", before: { pitch: "Un idle" }, after: { pitch: "Un idle RPG" } });
  });

  it("aucun outil de suppression, de droits, d'historique, de publication ni d'export", async () => {
    const { ADMIN_TOOL_SPECS } = await import("./tools");
    const names = ADMIN_TOOL_SPECS.map((t) => t.name);
    expect(names.filter((n) => /delete|remove|role|right|permission|publish(?!ed)|export|history(?!.*get)|purge/i.test(n) && n !== "unpublishContent")).toEqual([]);
    for (const t of ADMIN_TOOL_SPECS) if (t.confirm) expect(typeof t.summarize, t.name).toBe("function");
    expect(ADMIN_TOOL_SPECS.filter((t) => t.confirm).map((t) => t.name).sort()).toEqual(["draftNews", "unpublishContent", "updateGameSheet"]);
  });
});

describe("lookupPlayer (support)", () => {
  beforeEach(async () => {
    await db.insert(players).values({ id: "pl1", email: "jean.dupont@exemple.fr", username: "Jeannot", displayName: "Jeannot", passwordHash: "x", consentVersion: "v1", consentAt: NOW, createdAt: NOW });
  });

  it("propriétaire, identifiant exact : fiche minimale, e-mail masqué, consultation journalisée", async () => {
    const r = await lookupPlayer.run({ identifier: "jeannot", reason: "sauvegarde perdue signalée sur Discord" }, ctx());
    expect(r.data).toMatchObject({ found: true, player: { username: "Jeannot", email: "j***@exemple.fr" } });
    expect(JSON.stringify(r.data)).not.toContain("jean.dupont");
    const [a] = await db.select().from(auditLog);
    expect(a).toMatchObject({ userId: "u-erwann", action: "agent_player_lookup", target: "player:pl1", rowCount: 1 });
  });

  it("pas de recherche partielle (pas d'énumération), mais la tentative est journalisée", async () => {
    const r = await lookupPlayer.run({ identifier: "Jean", reason: "test de recherche partielle" }, ctx());
    expect(r.data).toMatchObject({ found: false });
    expect(await db.select().from(auditLog)).toHaveLength(1);
  });

  it("refusé à un éditeur", async () => {
    expect(lookupPlayer.roles).toEqual(["owner"]);
    await expect(lookupPlayer.run({ identifier: "Jeannot", reason: "sauvegarde perdue signalée" }, ctx(akan))).rejects.toThrow("forbidden");
    expect(await db.select().from(auditLog)).toHaveLength(0);
  });

  it("masque les adresses", () => {
    expect(maskEmail("a@b.c")).toBe("a***@b.c");
    expect(maskEmail(null)).toBeNull();
  });
});
