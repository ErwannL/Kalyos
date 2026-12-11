// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { games, onboardingProgress, onboardingSeen, players, releases, users, type Player, type User } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { exportPlayerData } from "@/lib/players/accounts";
import { getProgress, markSeen, saveProgress, sessionKeyOf, type Subject } from "./progress";
import { loadStudioState } from "./state";
import { decideOnboarding, type Viewer } from "./service";
import { getOnboardingStats } from "./stats";
import type { ProgressUpdate } from "./types";

vi.mock("server-only", () => ({}));

type Db = Awaited<ReturnType<typeof createTestDb>>;
let db: Db;
const NOW = new Date("2026-12-11T12:00:00.000Z");
let releaseId = 1000;

async function addGame(slug: string, status: "sorti" | "en-cours" | "en-projet", sortOrder: number) {
  await db.insert(games).values({
    id: `g-${slug}`,
    slug,
    name: slug.charAt(0).toUpperCase() + slug.slice(1),
    pitch: `Pitch ${slug}`,
    status,
    genre: "Idle",
    accentColor: "#ffffff",
    published: true,
    sortOrder,
    updatedAt: NOW,
  });
}

async function addRelease(slug: string, tag: string, publishedAt: Date) {
  releaseId += 1;
  await db.insert(releases).values({
    id: `r-${releaseId}`,
    gameId: `g-${slug}`,
    githubReleaseId: releaseId,
    tag,
    name: `Version ${tag}`,
    htmlUrl: `https://github.com/ErwannL/${slug}/releases/tag/${tag}`,
    publishedAt,
    createdAt: publishedAt,
  });
}

let bob: Player;
let olivia: User;
const playerViewer = (session: string): Viewer => ({ subject: { kind: "player", id: bob.id }, sessionKey: sessionKeyOf(session), player: bob, staff: null });
const staffViewer = (session: string): Viewer => ({ subject: { kind: "staff", id: olivia.id }, sessionKey: sessionKeyOf(session), player: null, staff: olivia });
const bobSubject: Subject = { kind: "player", id: "p-bob" };
const update = (over: Partial<ProgressUpdate>): ProgressUpdate => ({
  tour: "user",
  status: "in-progress",
  stepId: "welcome",
  stepIndex: 0,
  stepCount: 6,
  device: "desktop",
  ...over,
});

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(players).values({
    id: "p-bob",
    email: "bob@x.test",
    username: "Bob",
    displayName: "Bob",
    passwordHash: "x",
    consentVersion: "v1",
    consentAt: NOW,
    createdAt: NOW,
  });
  await db.insert(users).values({ id: "u-olivia", email: "olivia@x.test", name: "Olivia", passwordHash: "x", role: "owner", createdAt: NOW });
  bob = (await db.select().from(players))[0]!;
  olivia = (await db.select().from(users))[0]!;
  await addGame("ascendrya", "en-cours", 0);
  await addGame("projet-5", "en-projet", 1);
  await addRelease("ascendrya", "v1.0", new Date("2026-12-01T10:00:00Z"));
});

describe("première connexion, reprise et fin de la visite utilisateur", () => {
  it("première connexion : la visite démarre au début, générée depuis la base", async () => {
    const d = await decideOnboarding(db, "public", playerViewer("s1"), "fr");
    expect(d.persist).toBe(true);
    expect(d.autostart?.stepIndex).toBe(0);
    expect(d.autostart?.tour.kind).toBe("user");
    expect(d.autostart?.tour.steps.map((s) => s.id)).toContain("project-ascendrya");
  });

  it("interrompue sans être fermée (rechargement) : reprise à l'étape enregistrée ; fermée : proposée dans « Aide »", async () => {
    await saveProgress(db, bobSubject, update({ stepId: "account-games", stepIndex: 4 }), NOW);
    const resumed = await decideOnboarding(db, "public", playerViewer("s1"), "fr");
    expect(resumed.autostart?.tour.steps[resumed.autostart.stepIndex]?.id).toBe("account-games");

    await saveProgress(db, bobSubject, update({ status: "paused", stepId: "account-games", stepIndex: 4 }), NOW);
    const paused = await decideOnboarding(db, "public", playerViewer("s1"), "fr");
    expect(paused.autostart).toBeNull();
    expect(paused.help.resumeUser).toEqual({ stepIndex: 4, stepCount: 6 });
  });

  it("une étape en retard ne rouvre pas une visite terminée ; la relancer repart de zéro", async () => {
    await saveProgress(db, bobSubject, update({ status: "completed", stepId: "finish", stepIndex: 5 }), NOW);
    await saveProgress(db, bobSubject, update({ stepId: "assistant", stepIndex: 4 }), NOW);
    expect((await getProgress(db, bobSubject, "user"))?.status).toBe("completed");
    const later = new Date(NOW.getTime() + 1000);
    await saveProgress(db, bobSubject, update({ stepIndex: 0 }), later);
    const row = await getProgress(db, bobSubject, "user");
    expect(row).toMatchObject({ status: "in-progress", stepIndex: 0, completedAt: null });
    expect(row?.startedAt.getTime()).toBe(later.getTime());
  });
});

describe("« Quoi de neuf » à la connexion suivante", () => {
  async function finishTour(session: string) {
    await saveProgress(db, bobSubject, update({ status: "completed", stepId: "finish", stepIndex: 5 }), NOW);
    await markSeen(db, bobSubject, await loadStudioState(db), sessionKeyOf(session), NOW);
  }

  it("rien pendant la même connexion ; rien de neuf à la suivante ; une release ajoutée apparaît, et seulement elle", async () => {
    await finishTour("s1");
    expect((await decideOnboarding(db, "public", playerViewer("s1"), "fr")).autostart).toBeNull();
    expect((await decideOnboarding(db, "public", playerViewer("s2"), "fr")).autostart).toBeNull();

    await addRelease("ascendrya", "v1.1", new Date("2026-12-11T09:00:00Z"));
    // Même connexion (s2, déjà vérifiée) : pas de mini-visite en pleine navigation.
    expect((await decideOnboarding(db, "public", playerViewer("s2"), "fr")).autostart).toBeNull();
    const next = await decideOnboarding(db, "public", playerViewer("s3"), "fr");
    expect(next.autostart?.tour.kind).toBe("whats-new");
    expect(next.autostart?.tour.steps.map((s) => s.title)).toEqual(["Nouvelle version d'Ascendrya : v1.1"]);

    // Vue (fin de la mini-visite) : plus rien aux connexions suivantes.
    await markSeen(db, bobSubject, await loadStudioState(db), sessionKeyOf("s3"), NOW);
    expect((await decideOnboarding(db, "public", playerViewer("s4"), "fr")).autostart).toBeNull();
  });

  it("une visite passée compte comme vue : le « Quoi de neuf » prend le relais ensuite", async () => {
    await saveProgress(db, bobSubject, update({ status: "skipped", stepId: "projects", stepIndex: 1 }), NOW);
    await markSeen(db, bobSubject, await loadStudioState(db), sessionKeyOf("s1"), NOW);
    await addGame("riftline", "en-cours", 2);
    const d = await decideOnboarding(db, "public", playerViewer("s2"), "fr");
    expect(d.autostart?.tour.steps.map((s) => s.id)).toEqual(["new-project-g-riftline"]);
  });

  it("l'assistant arrive sur le site : annoncé une fois aux comptes qui avaient déjà fait la visite", async () => {
    vi.stubEnv("AGENT_MODEL_DRIVER", "");
    vi.stubEnv("AGENT_ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("CLAUDE_API_KEY", "");
    vi.stubEnv("AGENT_USER_ENABLED", "");
    await finishTour("s1");
    // Une clé d'API seule (partagée avec Localize) ne met pas l'assistant en ligne : rien à annoncer.
    vi.stubEnv("AGENT_ANTHROPIC_API_KEY", "cle-de-test");
    expect((await decideOnboarding(db, "public", playerViewer("s2"), "fr")).autostart).toBeNull();
    vi.stubEnv("AGENT_ANTHROPIC_API_KEY", "");
    vi.stubEnv("AGENT_MODEL_DRIVER", "fake"); // widget de l'agent utilisateur désormais rendu (pilote factice, hors production)
    const d = await decideOnboarding(db, "public", playerViewer("s3"), "fr");
    vi.unstubAllEnvs();
    expect(d.autostart?.tour.kind).toBe("whats-new");
    expect(d.autostart?.tour.steps.map((s) => s.title)).toEqual(["Nouveau sur le site : l'assistant Kalyos"]);
  });

  it("sans démarrage automatique (tests e2e) : la décision garde l'aide mais ne lance rien", async () => {
    const d = await decideOnboarding(db, "public", playerViewer("s1"), "fr", { autostart: false });
    expect(d).toMatchObject({ persist: true, autostart: null });
  });
});

describe("visite admin au premier accès", () => {
  it("un compte staff la voit une fois, puis plus jamais ; sur le site public il suit aussi la visite utilisateur", async () => {
    const first = await decideOnboarding(db, "admin", staffViewer("a1"), "fr");
    expect(first.autostart?.tour.kind).toBe("admin");
    expect(first.help.admin).toBe(true);
    await saveProgress(db, { kind: "staff", id: olivia.id }, update({ tour: "admin", status: "completed", stepId: "admin-finish", stepIndex: 9, stepCount: 10 }), NOW);
    expect((await decideOnboarding(db, "admin", staffViewer("a2"), "fr")).autostart).toBeNull();
    const pub = await decideOnboarding(db, "public", staffViewer("a2"), "fr");
    expect(pub.autostart?.tour.kind).toBe("user");
    expect(pub.autostart?.tour.steps.map((s) => s.id)).toContain("account");
  });

  it("un visiteur sans compte n'a ni visite automatique ni progression enregistrée", async () => {
    const d = await decideOnboarding(db, "public", { subject: null, sessionKey: null, player: null, staff: null }, "fr");
    expect(d).toMatchObject({ persist: false, autostart: null });
  });
});

describe("mesure : taux de fin et étape abandonnée", () => {
  it("agrège par visite, sur la période", async () => {
    for (const [i, [status, stepId]] of ([
      ["completed", "finish"],
      ["skipped", "projects"],
      ["paused", "projects"],
      ["paused", "account-games"],
    ] as const).entries()) {
      await db.insert(players).values({
        id: `p${i}`,
        displayName: `P${i}`,
        passwordHash: "x",
        consentVersion: "v1",
        consentAt: NOW,
        createdAt: NOW,
      });
      await saveProgress(db, { kind: "player", id: `p${i}` }, update({ status, stepId }), NOW);
    }
    const stats = await getOnboardingStats(db, { from: new Date("2026-12-01T00:00:00Z") });
    const user = stats.tours.find((t) => t.tour === "user")!;
    expect(user).toMatchObject({ started: 4, completed: 1, skipped: 1, inProgress: 2, completionRate: 0.25 });
    expect(user.mostAbandonedStep).toEqual({ stepId: "projects", count: 2 });
    expect((await getOnboardingStats(db, { from: new Date("2026-12-12T00:00:00Z") })).tours[0]!.started).toBe(0);
  });
});

describe("RGPD", () => {
  it("la progression figure dans l'export du joueur et disparaît avec son compte", async () => {
    await saveProgress(db, bobSubject, update({ status: "completed", stepId: "finish", stepIndex: 5 }), NOW);
    await markSeen(db, bobSubject, await loadStudioState(db), null, NOW);
    const data = await exportPlayerData(db, bob.id, NOW);
    expect(data?.onboarding_tours).toEqual([
      { tour: "user", status: "completed", step: "finish", device: "desktop", started_at: NOW.toISOString(), updated_at: NOW.toISOString(), completed_at: NOW.toISOString() },
    ]);
    expect(data?.onboarding_seen).toEqual([{ seen_at: NOW.toISOString() }]);
    await db.delete(players).where(eq(players.id, bob.id));
    expect(await db.select().from(onboardingProgress)).toEqual([]);
    expect(await db.select().from(onboardingSeen)).toEqual([]);
  });
});
