// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminHistory, crashGroups, crashReports, games, players, subscriptions, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import type { Mailer, MailMessage } from "@/lib/subscriptions/mailer";
import { MemoryMailer, clearMemoryMessages, memoryMessages } from "@/lib/subscriptions/mailer/memory";
import { buildWeeklySummary, renderWeeklySummary, sendWeeklySummary } from "./weekly";

vi.mock("server-only", () => ({}));

let db: Awaited<ReturnType<typeof createTestDb>>;
// Jeudi 10 décembre 2026 : la semaine précédente est du lundi 30 novembre au dimanche 6 décembre (heure de Paris, UTC+1).
const NOW = new Date("2026-12-10T14:00:00.000Z");
const IN = (d: string) => new Date(d);
const WEBHOOK = "https://discord.com/api/webhooks/123456/abc-DEF_ghi";

const hist = (id: string, actor: string, resId: string, label: string, at: string) => ({
  id,
  actorId: `u-${actor}`,
  actorName: actor,
  via: "admin" as const,
  action: "update" as const,
  resourceType: "game" as const,
  resourceId: resId,
  resourceLabel: label,
  createdAt: IN(at),
});
const sub = (id: string, at: string, gameId: string | null) => ({
  id,
  email: `${id}@secret.test`,
  gameId,
  consentTextVersion: "v1",
  consentAt: IN(at),
  confirmTokenHash: `c-${id}`,
  unsubscribeTokenHash: `u-${id}`,
  source: "accueil",
  createdAt: IN(at),
});
const player = (id: string, at: string) => ({
  id,
  email: `${id}@joueur.test`,
  username: id,
  displayName: `Joueur ${id}`,
  passwordHash: "x",
  consentVersion: "v1",
  consentAt: IN(at),
  createdAt: IN(at),
});

beforeEach(async () => {
  db = await createTestDb();
  clearMemoryMessages();
  await db.insert(users).values([
    { id: "u-erwann", email: "erwann@staff.test", name: "Erwann", passwordHash: "x", role: "owner", locale: "fr", createdAt: NOW },
    { id: "u-akan", email: "akan@staff.test", name: "Akan", passwordHash: "x", role: "editor", locale: "en", createdAt: NOW },
  ]);
  await db.insert(games).values({ id: "g-asc", slug: "ascendrya", name: "Ascendrya", pitch: "Un idle", status: "en-cours", genre: "idle", accentColor: "#112233", published: true, updatedAt: NOW });
  await db.insert(adminHistory).values([
    hist("h1", "Erwann", "g-asc", "Ascendrya", "2026-11-30T08:00:00Z"), // lundi 9 h à Paris : dans la semaine
    hist("h2", "Erwann", "g-asc", "Ascendrya", "2026-12-04T10:00:00Z"),
    hist("h3", "Akan", "g-asc", "Ascendrya", "2026-12-06T22:30:00Z"), // dimanche 23 h 30 à Paris : dans la semaine
    hist("h4", "Akan", "g-x", "Hors semaine (lundi 0 h 30)", "2026-12-06T23:30:00Z"), // lundi 7 décembre, 0 h 30 : exclue
    hist("h5", "Akan", "g-y", "Avant (dimanche 23 h 30)", "2026-11-29T22:30:00Z"), // dimanche 29, 23 h 30 : exclue
  ]);
  await db.insert(subscriptions).values([
    sub("s1", "2026-12-01T10:00:00Z", "g-asc"),
    sub("s2", "2026-12-02T10:00:00Z", "g-asc"),
    sub("s3", "2026-12-03T10:00:00Z", null),
    sub("s4", "2026-11-25T10:00:00Z", "g-asc"), // semaine d'avant
    sub("s5", "2026-12-08T10:00:00Z", "g-asc"), // semaine en cours : ignorée
  ]);
  await db.insert(players).values([player("p1", "2026-12-02T10:00:00Z"), player("p2", "2026-11-26T10:00:00Z"), player("p3", "2026-11-27T10:00:00Z")]);
  await db.insert(crashGroups).values([
    { id: "c-new", gameId: "g-asc", signature: "a", title: "Crash au chargement", crashType: "Crash", firstSeenAt: IN("2026-12-02T10:00:00Z"), lastSeenAt: IN("2026-12-03T10:00:00Z"), count: 3 },
    { id: "c-old", gameId: "g-asc", signature: "b", title: "Ancien crash", crashType: "Crash", firstSeenAt: IN("2026-11-20T10:00:00Z"), lastSeenAt: IN("2026-12-03T10:00:00Z"), count: 2 },
  ]);
  const rep = (id: string, groupId: string, at: string) => ({ id, groupId, gameId: "g-asc", appVersion: "1.2", platform: "Win64", engineVersion: "5.5", receivedAt: IN(at), archiveSize: 0 });
  await db.insert(crashReports).values([
    rep("r1", "c-new", "2026-12-02T10:00:00Z"),
    rep("r2", "c-new", "2026-12-03T10:00:00Z"),
    rep("r3", "c-new", "2026-12-04T10:00:00Z"),
    rep("r4", "c-old", "2026-12-03T10:00:00Z"),
    rep("r5", "c-old", "2026-11-25T10:00:00Z"),
  ]);
});

describe("buildWeeklySummary", () => {
  it("borne la semaine du lundi 0 h au lundi 0 h à Paris et compare à la semaine d'avant", async () => {
    const s = await buildWeeklySummary(db, NOW);
    expect(s.period).toMatchObject({ from: "2026-11-29T23:00:00.000Z", to: "2026-12-06T23:00:00.000Z", startDay: "2026-11-30", endDay: "2026-12-06" });
    expect(s.activity.total).toBe(3);
    expect(s.activity.byAuthor).toEqual([
      { name: "Erwann", count: 2 },
      { name: "Akan", count: 1 },
    ]);
    expect(s.activity.topResources).toEqual([{ type: "game", label: "Ascendrya", count: 3 }]);
    expect(s.stats.preregistrations).toEqual({ current: 2, previous: 1 });
    expect(s.stats.newsletter).toEqual({ current: 1, previous: 0 });
    expect(s.stats.newPlayers).toEqual({ current: 1, previous: 2 });
    expect(s.stats.crashReports).toEqual({ current: 4, previous: 1 });
    expect(s.crashes.newGroups).toBe(1);
    expect(s.crashes.top).toEqual([{ title: "Crash au chargement", game: "Ascendrya", reports: 3 }]);
    expect(s.questions).toEqual({ available: false, items: [] });
  });

  it("utilise la source de questions fréquentes quand elle est fournie, et tolère son échec", async () => {
    const ok = await buildWeeklySummary(db, NOW, { topQuestions: async () => [{ question: "Où sont mes sauvegardes ?", count: 4 }, { question: "Autre", count: 9 }] });
    expect(ok.questions.available).toBe(true);
    expect(ok.questions.items.map((q) => q.count)).toEqual([9, 4]);
    const ko = await buildWeeklySummary(db, NOW, { topQuestions: async () => { throw new Error("boom"); } });
    expect(ko.questions.available).toBe(false);
  });
});

describe("renderWeeklySummary", () => {
  it("période explicite, sans e-mail, dans les deux langues, description Discord bornée", async () => {
    const s = await buildWeeklySummary(db, NOW);
    const fr = renderWeeklySummary(s, "fr");
    const en = renderWeeklySummary(s, "en");
    expect(fr.text).toContain("du lundi 30 novembre au dimanche 6 décembre 2026");
    expect(fr.text).toContain("Pas encore disponible.");
    expect(en.text).toContain("from Monday 30 November to Sunday 6 December 2026");
    expect(en.text).toContain("Not available yet.");
    for (const r of [fr, en]) {
      const all = r.subject + r.text + r.markdown;
      expect(all).not.toMatch(/@\w+\.test/);
      expect(all).not.toContain("secret.test");
      expect(all).not.toContain("Joueur p1");
      expect(r.markdown.length).toBeLessThanOrEqual(4000);
    }
    const long = { ...s, questions: { available: true, items: Array.from({ length: 5 }, (_, i) => ({ question: "x".repeat(80), count: i + 1 })) }, activity: { ...s.activity, byAuthor: Array.from({ length: 400 }, (_, i) => ({ name: `Auteur ${i}`, count: 1 })) } };
    expect(renderWeeklySummary(long, "fr").markdown.length).toBeLessThanOrEqual(4000);
  });
});

describe("sendWeeklySummary", () => {
  const okFetch = () => vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

  it("Discord : un embed est posté sur le webhook, sans mention", async () => {
    const f = okFetch();
    const r = await sendWeeklySummary(db, NOW, { fetchImpl: f, mailer: null, env: { DISCORD_ADMIN_WEBHOOK_URL: WEBHOOK } });
    expect(r).toEqual({ discord: "sent", mails: { sent: 0, failed: 0 } });
    expect(f).toHaveBeenCalledOnce();
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(WEBHOOK);
    const body = JSON.parse(String(init!.body));
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds[0].description).toContain("Préinscriptions");
    expect(body.embeds[0].description.length).toBeLessThanOrEqual(4000);
  });

  it("mail : chaque compte staff reçoit le résumé dans sa langue", async () => {
    const r = await sendWeeklySummary(db, NOW, { fetchImpl: okFetch(), mailer: new MemoryMailer(), env: {} });
    expect(r).toEqual({ discord: "skipped", mails: { sent: 2, failed: 0 } });
    const msgs = memoryMessages();
    expect(msgs.map((m) => m.to).sort()).toEqual(["akan@staff.test", "erwann@staff.test"]);
    expect(msgs.find((m) => m.to === "erwann@staff.test")!.subject).toContain("Résumé hebdomadaire");
    expect(msgs.find((m) => m.to === "akan@staff.test")!.subject).toContain("weekly summary");
    for (const m of msgs) expect(m.text).not.toMatch(/@\w+\.test/);
  });

  it("Discord en erreur : les mails partent quand même", async () => {
    const f = vi.fn<typeof fetch>(async () => new Response("no", { status: 500 }));
    const r = await sendWeeklySummary(db, NOW, { fetchImpl: f, mailer: new MemoryMailer(), env: { DISCORD_ADMIN_WEBHOOK_URL: WEBHOOK } });
    expect(r.discord).toBe("error");
    expect(r.mails).toEqual({ sent: 2, failed: 0 });
  });

  it("mails en erreur : Discord part quand même, et un échec n'arrête pas les autres envois", async () => {
    const seen: MailMessage[] = [];
    const flaky: Mailer = {
      async send(m) {
        if (m.to === "erwann@staff.test") throw new Error("smtp");
        seen.push(m);
      },
    };
    const f = okFetch();
    const r = await sendWeeklySummary(db, NOW, { fetchImpl: f, mailer: flaky, env: { DISCORD_ADMIN_WEBHOOK_URL: WEBHOOK } });
    expect(r).toEqual({ discord: "sent", mails: { sent: 1, failed: 1 } });
    expect(seen).toHaveLength(1);
  });

  it("rien à envoyer sans canal configuré, et un webhook invalide est ignoré", async () => {
    const f = okFetch();
    expect(await sendWeeklySummary(db, NOW, { fetchImpl: f, mailer: null, env: {} })).toEqual({ discord: "skipped", mails: { sent: 0, failed: 0 } });
    const bad = await sendWeeklySummary(db, NOW, { fetchImpl: f, mailer: null, env: { DISCORD_ADMIN_WEBHOOK_URL: "https://evil.example/api/webhooks/1/x" } });
    expect(bad.discord).toBe("skipped");
    expect(f).not.toHaveBeenCalled();
  });
});
