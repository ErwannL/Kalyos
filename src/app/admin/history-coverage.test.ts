// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/db/test-db";
import { adminHistory, crashGroups, locEntries, players, subscriptions, users, type HistoryResource, type Role } from "@/db/schema";
import { listHistory, type HistoryItem } from "@/lib/history";

/**
 * Critère du lot « journal d'audit » : chaque type de modification faite dans l'admin produit une entrée complète
 * (qui, quoi, quand, avant, après). On passe par les VRAIES actions serveur, avec un utilisateur de session simulé.
 */

let role: Role = "owner";
const me = () => ({ id: "u-erwann", name: "Erwann", role, locale: "fr" as const });
vi.mock("@/lib/auth/guards", () => ({
  LOGIN_PATH: "/admin/connexion",
  requireUser: async () => me(),
  requireRole: async (r: Role) => {
    if (role !== r) throw new Error("FORBIDDEN");
    return me();
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), forbidden: vi.fn() }));
vi.mock("server-only", () => ({}));
let db: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db/client", async (orig) => ({ ...(await orig<typeof import("@/db/client")>()), getDb: () => db }));
const blobs = new Map<string, Uint8Array>();
vi.mock("@/lib/media/storage", async (orig) => ({
  ...(await orig<typeof import("@/lib/media/storage")>()),
  getStorage: () => ({
    put: async (k: string, b: Uint8Array) => void blobs.set(k, b),
    delete: async (k: string) => void blobs.delete(k),
    url: (k: string) => `/media/${k}`,
  }),
}));
vi.mock("@/lib/crash/storage", async (orig) => ({ ...(await orig<typeof import("@/lib/crash/storage")>()), getCrashStorage: () => null }));

const jeux = await import("./jeux/actions");
const donnees = await import("./jeux/actions-donnees");
const pagesA = await import("./pages/actions");
const medias = await import("./medias/actions");
const presse = await import("./presse/actions");
const comptes = await import("./actions");
const crashs = await import("./crashs/actions");
const abonnements = await import("./abonnements/actions");
const localize = await import("./localize/actions");

const fd = (o: Record<string, string | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

beforeEach(async () => {
  db = await createTestDb();
  role = "owner";
  blobs.clear();
  await db.insert(users).values({ id: "u-erwann", email: "erwann@x.test", name: "Erwann", passwordHash: "x", role: "owner", createdAt: new Date() });
});

async function entries(type: HistoryResource): Promise<HistoryItem[]> {
  return (await listHistory(db, { resourceType: type }, 1, 200)).items.reverse();
}

/** Une entrée « complète » : auteur, date, action, ressource, et l'avant / l'après attendus selon l'action. */
function expectComplete(e: HistoryItem | undefined, action: string) {
  expect(e, `entrée ${action} manquante`).toBeDefined();
  expect(e!.actorId).toBe("u-erwann");
  expect(e!.actorName).toBe("Erwann");
  expect(e!.via).toBe("admin");
  expect(e!.action).toBe(action);
  expect(e!.resourceId).toBeTruthy();
  expect(e!.resourceLabel).toBeTruthy();
  expect(e!.createdAt).toBeInstanceOf(Date);
  if (action === "create" || action === "import") expect(e!.before).toBeNull();
  else expect(e!.before).not.toBeNull();
  if (action === "delete") expect(e!.after).toBeNull();
  else expect(e!.after).not.toBeNull();
}

async function createGame(name = "Ascendrya", slug = "ascendrya") {
  await jeux.saveGameAction({}, fd({ slug, name, pitch: "Un idle", status: "en-cours", genre: "idle", accentColor: "#112233" }));
  const [g] = (await listHistory(db, { resourceType: "game", action: "create", resourceQuery: name })).items;
  return g!.resourceId;
}

describe("chaque modification de l'admin produit une entrée complète", () => {
  it("jeux : création, modification (et lien GitHub), publication, dépublication, ordre, suppression", async () => {
    const id = await createGame();
    await createGame("Riftline", "riftline");
    await jeux.saveGameAction({}, fd({ id, slug: "ascendrya", name: "Ascendrya", pitch: "Un idle RPG", status: "en-cours", genre: "idle", accentColor: "#112233", githubRepo: "ErwannL/idleproject" }));
    await jeux.togglePublishedAction(fd({ id, published: "true" }));
    await jeux.togglePublishedAction(fd({ id, published: "false" }));
    await jeux.moveGameAction(fd({ id, direction: "down" }));
    await jeux.deleteGameAction(fd({ id }));
    const g = (await entries("game")).filter((e) => e.resourceId === id);
    expect(g.map((e) => e.action)).toEqual(["create", "update", "publish", "unpublish", "reorder", "delete"]);
    for (const e of g) expectComplete(e, e.action);
    expect(g[1]).toMatchObject({ before: { pitch: "Un idle", githubRepo: null }, after: { pitch: "Un idle RPG", githubRepo: "ErwannL/idleproject" } });
    expect(g[2]).toMatchObject({ before: { published: false }, after: { published: true } });
    const link = await entries("github_link");
    expectComplete(link[0], "create");
    expect(link[0]!.after).toEqual({ githubRepo: "ErwannL/idleproject", githubLinkPublic: false });
  });

  it("pages : création, modification, suppression", async () => {
    await pagesA.savePageAction({}, fd({ slug: "faq", title: "FAQ", body: "Questions" }));
    const id = (await entries("page"))[0]!.resourceId;
    await pagesA.savePageAction({}, fd({ id, slug: "faq", title: "Foire aux questions", body: "Questions" }));
    await pagesA.deletePageAction(fd({ id }));
    const p = await entries("page");
    expect(p.map((e) => e.action)).toEqual(["create", "update", "delete"]);
    p.forEach((e) => expectComplete(e, e.action));
    expect(p[1]).toMatchObject({ before: { title: "FAQ" }, after: { title: "Foire aux questions" } });
  });

  it("médias (assets) : téléversement, texte alternatif, suppression", async () => {
    await medias.uploadMediaAction({}, fd({ file: new File([PNG], "banniere.png", { type: "image/png" }), alt: "Bannière" }));
    const id = (await entries("media"))[0]!.resourceId;
    await medias.updateAltAction({}, fd({ id, alt: "Bannière d'Ascendrya" }));
    await medias.deleteMediaAction(fd({ id }));
    const m = await entries("media");
    expect(m.map((e) => e.action)).toEqual(["create", "update", "delete"]);
    m.forEach((e) => expectComplete(e, e.action));
    expect(m[0]!.resourceLabel).toBe("banniere.png");
    expect(m[1]).toMatchObject({ before: { alt: "Bannière" }, after: { alt: "Bannière d'Ascendrya" } });
  });

  it("espace presse", async () => {
    await presse.savePressAction({}, fd({ studioText: "Studio", contact: "presse@kalyos.test" }));
    const [e] = await entries("press");
    expectComplete(e, "update");
    expect(e!.after).toMatchObject({ studioText: "Studio" });
  });

  it("comptes staff : création et langue, sans e-mail ni mot de passe", async () => {
    await comptes.createUserAction({}, fd({ email: "akan@kalyos.test", name: "Akan", role: "editor", password: "un-mot-de-passe-long" }));
    await comptes.setLocaleAction({}, fd({ locale: "en" }));
    const a = await entries("account");
    expect(a.map((e) => e.action)).toEqual(["create", "update"]);
    a.forEach((e) => expectComplete(e, e.action));
    expect(a[0]!.after).toEqual({ name: "Akan", role: "editor", locale: "fr", githubUsername: null, githubPublic: false });
    expect(a[1]).toMatchObject({ resourceId: "u-erwann", before: { locale: "fr" }, after: { locale: "en" } });
    const raw = JSON.stringify(await db.select().from(adminHistory));
    expect(raw).not.toMatch(/akan@kalyos\.test|un-mot-de-passe-long|argon2/);
  });

  it("succès et classements : création, modification, suppression", async () => {
    const gameId = await createGame();
    await donnees.saveAchievementAction({}, fd({ gameId, key: "first", name: "Premier pas" }));
    const aid = (await entries("achievement"))[0]!.resourceId;
    await donnees.saveAchievementAction({}, fd({ gameId, id: aid, key: "first", name: "Tout premier pas" }));
    await donnees.deleteAchievementAction(fd({ gameId, id: aid }));
    await donnees.saveLeaderboardAction({}, fd({ gameId, key: "score", name: "Score", order: "desc" }));
    const lid = (await entries("leaderboard"))[0]!.resourceId;
    await donnees.saveLeaderboardAction({}, fd({ gameId, id: lid, key: "score", name: "Meilleur score", order: "desc" }));
    await donnees.deleteLeaderboardAction(fd({ gameId, id: lid }));
    for (const type of ["achievement", "leaderboard"] as const) {
      const list = await entries(type);
      expect(list.map((e) => e.action)).toEqual(["create", "update", "delete"]);
      list.forEach((e) => expectComplete(e, e.action));
    }
  });

  it("crashs : statut, rotation de la clé (sans la clé), suppression d'un groupe", async () => {
    const gameId = await createGame();
    const now = new Date();
    await db.insert(crashGroups).values({ id: "cg1", gameId, signature: "s", title: "Null pointer", crashType: "Crash", firstSeenAt: now, lastSeenAt: now });
    await crashs.setCrashStatusAction(fd({ id: "cg1", status: "en-cours" }));
    await crashs.rotateIngestKeyAction(fd({ gameId }));
    await crashs.deleteCrashGroupAction(fd({ id: "cg1" }));
    const c = await entries("crash_group");
    expect(c.map((e) => e.action)).toEqual(["status", "delete"]);
    c.forEach((e) => expectComplete(e, e.action));
    expect(c[0]).toMatchObject({ before: { status: "nouveau" }, after: { status: "en-cours" } });
    const [k] = await entries("crash_key");
    expectComplete(k, "rotate_key");
    expect(Object.keys(k!.after!)).toEqual(["configured", "rotatedAt"]);
  });

  it("abonnements : suppression d'une inscription, sans l'adresse", async () => {
    await db.insert(subscriptions).values({
      id: "s1",
      email: "joueur@exemple.fr",
      consentTextVersion: "v1",
      consentAt: new Date(),
      confirmTokenHash: "c",
      unsubscribeTokenHash: "u",
      source: "site",
      createdAt: new Date(),
    });
    await abonnements.deleteSubscriptionAction(fd({ id: "s1" }));
    const [e] = await entries("subscription");
    expectComplete(e, "delete");
    expect(JSON.stringify(e)).not.toContain("joueur@exemple.fr");
  });

  it("Localize : projet, fichier, entrée, mémoire de série", async () => {
    await localize.createProjectAction({}, fd({ name: "Ascendrya FR", targetLang: "fr" }));
    const projectId = (await entries("loc_project"))[0]!.resourceId;
    const csv = new File(["Key,SourceString\nA,Hello\nB,World\n"], "Game.csv", { type: "text/csv" });
    await localize.uploadFileAction({}, fd({ projectId, file: csv }));
    const fileId = (await entries("loc_file"))[0]!.resourceId;
    const [entry] = await db.select().from(locEntries).where(eq(locEntries.fileId, fileId));
    await localize.updateEntryAction({}, fd({ id: entry!.id, target: "Bonjour", state: "relu", notes: "" }));
    await localize.saveGlossaryAction({}, fd({ projectId, sourceTerm: "Mana", translation: "Mana" }));
    const gid = (await entries("loc_memory"))[0]!.resourceId.split(":")[1]!;
    await localize.saveGlossaryAction({}, fd({ projectId, id: gid, sourceTerm: "Mana", translation: "Mâna" }));
    await localize.deleteGlossaryAction(fd({ projectId, id: gid }));
    await localize.deleteFileAction(fd({ id: fileId }));
    await localize.deleteProjectAction(fd({ id: projectId }));

    const p = await entries("loc_project");
    expect(p.map((e) => e.action)).toEqual(["create", "delete"]);
    const f = await entries("loc_file");
    expect(f.map((e) => e.action)).toEqual(["import", "delete"]);
    const en = await entries("loc_entry");
    expect(en.map((e) => e.action)).toEqual(["update"]);
    expect(en[0]).toMatchObject({ before: { target: "", state: "à-traduire" }, after: { target: "Bonjour", state: "relu" } });
    const mem = await entries("loc_memory");
    expect(mem.map((e) => e.action)).toEqual(["create", "update", "delete"]);
    for (const e of [...p, ...f, ...en, ...mem]) expectComplete(e, e.action);
  });

  it("aucune donnée de joueur dans l'historique après toutes ces actions", async () => {
    await db.insert(players).values({ id: "pl1", email: "pl@exemple.fr", displayName: "Joueur", passwordHash: "x", consentVersion: "v1", consentAt: new Date(), createdAt: new Date() });
    await createGame();
    const raw = JSON.stringify(await db.select().from(adminHistory));
    expect(raw).not.toContain("pl@exemple.fr");
  });
});
