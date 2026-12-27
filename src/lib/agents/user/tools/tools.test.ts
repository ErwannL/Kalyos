// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { githubAudits, pressSettings } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { executeTool } from "../../core/tool";
import type { AgentTool, Principal, ToolContext } from "../../core/types";
import { NOW, player, visitor } from "../../core/test-helpers";
import { GITHUB_PUBLIC_URL, seedWorld, type World } from "../test-fixtures";
import { GAME_FACTS } from "@/content/game-facts";
import type { GameUpdate } from "@/lib/game-updates";
import { getChangelog, getContactInfo, getLatestRelease, getMyPreregistrations, getMySaves, listProjects, resolveGame, searchKnowledgeTool, startGuidedTour } from "./index";

/** Versions lues dans les dépôts des jeux : aucune par défaut, `updates.set(slug, …)` pour en poser une. */
const updates = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/game-updates", async (original) => ({
  ...(await original<typeof import("@/lib/game-updates")>()),
  getGameUpdates: async (slugs: string[]) => new Map(slugs.filter((s) => updates.has(s)).map((s) => [s, updates.get(s) as GameUpdate])),
}));

let db: Awaited<ReturnType<typeof createTestDb>>;
let world: World;
beforeEach(async () => {
  updates.clear();
  db = await createTestDb();
  world = await seedWorld(db);
});

const ctx = (principal: Principal = visitor(), lang: "fr" | "en" = "fr"): ToolContext => ({ db, principal, lang, now: NOW, confirmed: false });
async function call(tool: AgentTool, input: unknown, principal?: Principal, lang?: "fr" | "en") {
  const r = await executeTool(tool, input, ctx(principal, lang));
  return { ...r, data: r.data as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any -- accès libre aux champs pour les assertions
}

describe("resolveGame", () => {
  it("slug exact", async () => {
    expect(await resolveGame(db, "ascendrya")).toMatchObject({ found: true, game: { name: "Ascendrya" } });
  });
  it("nom avec casse ou accents différents", async () => {
    expect(await resolveGame(db, "ÉTOILE noire")).toMatchObject({ found: true, game: { slug: "etoile-noire" } });
    expect(await resolveGame(db, "etoile noire")).toMatchObject({ found: true, game: { slug: "etoile-noire" } });
    expect(await resolveGame(db, "  ASCENDRYA ")).toMatchObject({ found: true, game: { slug: "ascendrya" } });
  });
  it("préfixe", async () => {
    expect(await resolveGame(db, "lumi")).toMatchObject({ found: true, game: { slug: "lumiraw" } });
  });
  it("inconnu : candidats = noms des jeux publiés seulement", async () => {
    const r = await resolveGame(db, "zelda");
    expect(r).toEqual({ found: false, candidates: ["Ascendrya", "Lumiraw", "Projet 5", "Étoile Noire"] });
  });
  it("ambigu : préfixe commun à deux jeux publiés", async () => {
    const { games } = await import("@/db/schema");
    await db.insert(games).values({ id: "lumina", slug: "lumina", name: "Lumina", pitch: "", status: "en-projet", genre: "x", accentColor: "#fff", published: true, updatedAt: NOW });
    const r = await resolveGame(db, "lumi");
    expect(r).toMatchObject({ found: false });
    expect((r as { candidates: string[] }).candidates).toContain("Lumina");
    expect(await resolveGame(db, "lumin")).toMatchObject({ found: true, game: { slug: "lumina" } });
    expect((await resolveGame(db, "")).found).toBe(false);
  });
  it("ambigu : deux jeux de même nom", async () => {
    const { games } = await import("@/db/schema");
    await db.insert(games).values({ id: "dup", slug: "ascendrya-bis", name: "ascendrya", pitch: "", status: "en-cours", genre: "x", accentColor: "#fff", published: true, updatedAt: NOW });
    const r = await resolveGame(db, "ASCENDRYA");
    expect(r.found).toBe(false);
    // le slug exact reste prioritaire
    expect(await resolveGame(db, "ascendrya-bis")).toMatchObject({ found: true, game: { id: "dup" } });
  });
  it("un jeu non publié est introuvable, par slug comme par nom", async () => {
    for (const q of ["jeu-secret", "Jeu Secret", "jeu sec"]) {
      const r = await resolveGame(db, q);
      expect(r.found, q).toBe(false);
      expect(JSON.stringify(r)).not.toContain("Secret");
    }
  });
});

describe("getLatestRelease", () => {
  it("dernière version stable : tag, nom, date, résumé court", async () => {
    const r = await call(getLatestRelease, { game: "Ascendrya" });
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ found: true, game: "Ascendrya", latest: { version: "v1.2.0", name: "Ascension améliorée", publishedAt: "2026-12-05" } });
    expect(r.data.latest.summary.length).toBeLessThanOrEqual(300);
    expect(r.sources).toEqual([expect.objectContaining({ kind: "release", title: "Ascendrya v1.2.0", ref: "v1.2.0", url: "/jeux/ascendrya" })]);
  });
  it("la préversion n'est pas la dernière version", async () => {
    const r = await call(getLatestRelease, { game: "ascendrya" });
    expect(JSON.stringify(r.data)).not.toContain("beta");
  });
  it("jeu sans release : le dit, avec la source du jeu", async () => {
    const r = await call(getLatestRelease, { game: "Lumiraw" });
    expect(r.data).toMatchObject({ found: true, latest: null });
    expect(r.sources[0]).toMatchObject({ kind: "game", title: "Lumiraw" });
  });
  it("jeu inconnu : candidats", async () => {
    const r = await call(getLatestRelease, { game: "Zelda" });
    expect(r.data).toEqual({ found: false, candidates: ["Ascendrya", "Lumiraw", "Projet 5", "Étoile Noire"] });
  });
  it("entrée invalide : erreur d'outil, run non appelé", async () => {
    expect((await call(getLatestRelease, { game: "" })).error).toBe("invalid_input");
    expect((await call(getLatestRelease, { game: "x".repeat(81) })).error).toBe("invalid_input");
  });
  it("sans jeu : tous les jeux publiés, du plus récemment mis à jour au plus ancien, jamais la date de leur carte", async () => {
    updates.set("lumiraw", { version: null, publishedAt: new Date("2026-12-06T23:30:00Z"), history: [] });
    const r = await call(getLatestRelease, {});
    expect(r.data.games).toEqual([
      { game: "Lumiraw", latest: { version: null, name: null, publishedAt: "2026-12-07" } }, // jour de Paris
      { game: "Ascendrya", latest: { version: "v1.2.0", name: "Ascension améliorée", publishedAt: "2026-12-05" } },
      { game: "Étoile Noire", latest: null },
    ]);
    // `games.updated_at` vaut NOW pour toutes les cartes : cette date ne doit sortir nulle part.
    expect(JSON.stringify(r)).not.toContain(NOW.toISOString().slice(0, 10));
    expect(r.sources.map((s) => [s.title, s.updatedAt])).toEqual([
      ["Lumiraw", "2026-12-06T23:30:00.000Z"],
      ["Ascendrya v1.2.0", "2026-12-05T10:00:00.000Z"],
      ["Étoile Noire", undefined],
    ]);
  });
  it("version du dépôt plus récente que la dernière release reçue : elle gagne", async () => {
    updates.set("ascendrya", { version: "1.4.0", publishedAt: new Date("2026-12-10T10:00:00Z"), history: [] });
    const r = await call(getLatestRelease, { game: "Ascendrya" });
    expect(r.data.latest).toEqual({ version: "1.4.0", name: null, publishedAt: "2026-12-10", summary: "" });
  });
  it("même version des deux côtés : la release reçue, avec ses notes, une seule fois", async () => {
    updates.set("ascendrya", { version: "1.2.0", publishedAt: new Date("2026-12-10T10:00:00Z"), history: [{ version: "1.2.0", publishedAt: new Date("2026-12-10T10:00:00Z"), title: "Titre du dépôt", notes: "" }] });
    const r = await call(getChangelog, { game: "Ascendrya" });
    expect(r.data.releases.map((x: { version: string }) => x.version)).toEqual(["v1.2.0", "v1.1.0", "v1.0.0"]);
    expect(r.data.releases[0].name).toBe("Ascension améliorée");
  });
  it("jeu provisoire : aucune version de son dépôt", async () => {
    updates.set("projet-5", { version: "0.3.0", publishedAt: new Date("2026-12-10T10:00:00Z"), history: [] });
    expect((await call(getLatestRelease, { game: "Projet 5" })).data.latest).toBeNull();
    expect(JSON.stringify(await call(getLatestRelease, {}))).not.toMatch(/Projet 5|0\.3\.0/);
  });
});

describe("getChangelog", () => {
  it("jeu sans notes : le dit, avec sa dernière mise à jour", async () => {
    updates.set("lumiraw", { version: null, publishedAt: new Date("2026-12-06T10:00:00Z"), history: [] });
    const r = await call(getChangelog, { game: "Lumiraw" });
    expect(r.data).toEqual({ found: true, game: "Lumiraw", releases: [], latest: { version: null, name: null, publishedAt: "2026-12-06" } });
  });
  it("versions du dépôt : titre, notes, et date nulle si elle n'est pas connue", async () => {
    updates.set("lumiraw", {
      version: "2.1.0",
      publishedAt: new Date("2026-12-06T10:00:00Z"),
      history: [
        { version: "2.1.0", publishedAt: new Date("2026-12-06T10:00:00Z"), title: "Bulles rondes", notes: "- Un changement" },
        { version: "2.0.0", publishedAt: null, title: "Lancement", notes: "" },
      ],
    });
    const r = await call(getChangelog, { game: "Lumiraw" });
    expect(r.data.releases).toEqual([
      { version: "2.1.0", name: "Bulles rondes", publishedAt: "2026-12-06", notes: "- Un changement", truncated: false },
      { version: "2.0.0", name: "Lancement", publishedAt: null, notes: "", truncated: false },
    ]);
    expect((await call(getChangelog, { game: "Lumiraw", version: "v2.0.0" })).data.releases).toHaveLength(1);
  });
  it("sans version : les 3 dernières, sans préversion", async () => {
    const r = await call(getChangelog, { game: "Ascendrya" });
    expect(r.data.releases.map((x: { version: string }) => x.version)).toEqual(["v1.2.0", "v1.1.0", "v1.0.0"]);
    expect(r.sources).toHaveLength(3);
  });
  it("version précise, avec ou sans « v »", async () => {
    for (const v of ["1.1.0", "v1.1.0", "V1.1.0"]) {
      const r = await call(getChangelog, { game: "Ascendrya", version: v });
      expect(r.data.releases).toHaveLength(1);
      expect(r.data.releases[0].notes).toContain("boutique de reliques");
      expect(r.data.releases[0].notes).toContain("- ");
    }
  });
  it("texte tronqué proprement à 1 500 caractères au plus, URL GitHub retirée", async () => {
    const r = await call(getChangelog, { game: "Ascendrya", version: "1.2.0" });
    const notes: string = r.data.releases[0].notes;
    expect(notes.length).toBeLessThanOrEqual(1500);
    expect(r.data.releases[0].truncated).toBe(true);
    expect(notes.endsWith("…")).toBe(true);
    expect(notes).not.toMatch(/github|Détail lon…$/i);
    expect(notes).not.toMatch(/ \S$/); // pas de mot coupé en fin
  });
  it("une version qui n'existe pas : liste des versions publiées", async () => {
    const r = await call(getChangelog, { game: "Ascendrya", version: "9.9.9" });
    expect(r.data).toMatchObject({ found: true, releases: [], versionFound: false, availableVersions: ["v1.2.0", "v1.1.0", "v1.0.0"] });
  });
  it("la préversion n'est pas demandable", async () => {
    const r = await call(getChangelog, { game: "Ascendrya", version: "1.3.0-beta" });
    expect(r.data.releases).toEqual([]);
  });
  it("jamais de release d'un jeu non publié", async () => {
    const r = await call(getChangelog, { game: "Jeu Secret", version: "9.9.9" });
    expect(r.data.found).toBe(false);
    expect(JSON.stringify(r)).not.toContain("non publié");
  });
});

describe("getContactInfo", () => {
  it("vide : found false, source = page presse", async () => {
    const r = await call(getContactInfo, {});
    expect(r.data).toEqual({ found: false });
    expect(r.sources).toEqual([expect.objectContaining({ kind: "page", url: "/presse" })]);
  });
  it("« À compléter » (casse et Markdown compris) : found false", async () => {
    for (const c of ["À compléter", " à compléter ", "**À compléter**"]) {
      await db.update(pressSettings).set({ contact: c });
      expect((await call(getContactInfo, {})).data, c).toEqual({ found: false });
    }
  });
  it("renseigné : le texte public, adresse du lien mailto conservée", async () => {
    await db.update(pressSettings).set({ contact: "Écrivez à [l'équipe](mailto:contact@kalyos.example) ou via le site.", updatedAt: NOW });
    const r = await call(getContactInfo, {}, visitor(), "en");
    expect(r.data).toEqual({ found: true, contact: "Écrivez à l'équipe (contact@kalyos.example) ou via le site." });
    expect(r.sources[0]).toMatchObject({ url: "/en/presse" });
  });
});

describe("listProjects", () => {
  it("jeux publiés seulement, avec lien public éventuel, sans GitHub", async () => {
    const r = await call(listProjects, {});
    expect(r.data.projects.map((p: { name: string }) => p.name)).toEqual(["Ascendrya", "Lumiraw", "Projet 5", "Étoile Noire"]);
    expect(r.data.projects[0]).toMatchObject({ status: "en-cours", page: "/jeux/ascendrya", directUrl: "https://ascendrya.com/", announced: true });
    expect(r.data.projects.find((p: { name: string }) => p.name === "Étoile Noire").directUrl).toBeNull(); // adresse GitHub : jamais donnée
    expect(r.data.projects.find((p: { name: string }) => p.name === "Projet 5")).toMatchObject({ announced: false, pitch: null, genre: null });
    expect(r.data.allGamesPage).toBe("/jeux");
    expect(r.sources.filter((s) => s.kind === "game").map((s) => s.url)).toEqual(["/jeux/ascendrya", "/jeux/lumiraw", "/jeux/projet-5", "/jeux/etoile-noire"]);
    // Le lien direct n'est une source que si la réponse le donne.
    expect(r.sources.filter((s) => s.kind === "site")).toEqual([
      { kind: "site", title: "Ascendrya : lien direct", url: "https://ascendrya.com/", citedBy: ["https://ascendrya.com/"] },
      { kind: "site", title: "Lumiraw : lien direct", url: "https://lumiraw.example.com/", citedBy: ["https://lumiraw.example.com/"] },
    ]);
  });
  it("conversation en anglais : pages préfixées", async () => {
    const r = await call(listProjects, {}, visitor(), "en");
    expect(r.data).toMatchObject({ allGamesPage: "/en/jeux", projects: [{ page: "/en/jeux/ascendrya" }, {}, {}, {}] });
    expect(r.sources[0]).toMatchObject({ url: "/en/jeux/ascendrya" });
  });
  it("githubUrl : le repo du seul jeu autorisé (case cochée, dernier audit accepté), null pour les autres", async () => {
    const r = await call(listProjects, {});
    const byName = (n: string) => r.data.projects.find((p: { name: string }) => p.name === n);
    expect(byName("Lumiraw").githubUrl).toBe(GITHUB_PUBLIC_URL);
    expect(byName("Ascendrya").githubUrl).toBeNull(); // repo saisi, case décochée
    expect(byName("Étoile Noire").githubUrl).toBeNull(); // case cochée, audit refusé plus récent
    expect(byName("Projet 5").githubUrl).toBeNull(); // provisoire
    expect(r.data.projects.filter((p: { githubUrl: string | null }) => p.githubUrl)).toHaveLength(1);
    expect(r.sources.filter((s) => s.kind === "github")).toEqual([{ citedBy: [GITHUB_PUBLIC_URL], kind: "github", title: "Lumiraw sur GitHub", url: GITHUB_PUBLIC_URL }]);
    // Seule l'adresse du repo sort : jamais d'URL de release.
    expect(JSON.stringify(r)).not.toMatch(/releases|tag\/|html_?url|idleproject|ErwannL/i);
  });
  it("source GitHub en anglais, et filtre de statut : seulement les jeux listés", async () => {
    const en = await call(listProjects, {}, visitor(), "en");
    expect(en.sources.find((s) => s.kind === "github")).toMatchObject({ title: "Lumiraw on GitHub", url: GITHUB_PUBLIC_URL });
    const upcoming = await call(listProjects, { status: "en-projet" });
    expect(upcoming.sources.some((s) => s.kind === "github")).toBe(false);
    expect(upcoming.data.projects.every((p: { githubUrl: string | null }) => p.githubUrl === null)).toBe(true);
  });
  it("le contrôle est refait à chaque appel : un audit refusé arrivé après retire le lien aussitôt", async () => {
    expect((await call(listProjects, {})).data.projects[1].githubUrl).toBe(GITHUB_PUBLIC_URL);
    await db.insert(githubAudits).values({
      id: "late-refusal",
      repo: "kalyos-e2e/lumiraw",
      repoKey: "kalyos-e2e/lumiraw",
      verdict: "refuse",
      reasons: JSON.stringify([{ code: "secret", detail: "test" }]),
      report: "",
      trigger: "release",
      createdAt: new Date(NOW.getTime() + 1000),
    });
    const after = await call(listProjects, {});
    expect(after.data.projects[1].githubUrl).toBeNull();
    expect(after.sources.some((s) => s.kind === "github")).toBe(false);
  });
  it("infos pratiques et vraie dernière mise à jour de chaque jeu ; rien pour un jeu provisoire ni sans infos", async () => {
    updates.set("lumiraw", { version: null, publishedAt: new Date("2026-12-06T10:00:00Z"), history: [] });
    const r = await call(listProjects, {});
    const byName = (n: string) => r.data.projects.find((p: { name: string }) => p.name === n);
    expect(byName("Ascendrya").lastUpdate).toEqual({ version: "v1.2.0", publishedAt: "2026-12-05" });
    expect(byName("Lumiraw")).toMatchObject({ lastUpdate: { version: null, publishedAt: "2026-12-06" }, facts: { platforms: GAME_FACTS.lumiraw!.platforms } });
    expect(byName("Étoile Noire")).toMatchObject({ lastUpdate: null, facts: null });
    expect(byName("Projet 5")).toMatchObject({ lastUpdate: null, facts: null });
    expect(r.sources.find((s) => s.title === "Étoile Noire")).not.toHaveProperty("updatedAt");
    expect(JSON.stringify(r)).not.toContain(NOW.toISOString().slice(0, 10));
  });
  it("la description de l'outil annonce le lien GitHub public", () => {
    expect(listProjects.description).toMatch(/lien GitHub public/);
  });
  it("filtre par statut", async () => {
    const r = await call(listProjects, { status: "en-projet" });
    expect(r.data.projects.map((p: { name: string }) => p.name)).toEqual(["Projet 5", "Étoile Noire"]);
    expect((await call(listProjects, { status: "termine" })).error).toBe("invalid_input");
  });
});

describe("searchKnowledge (outil)", () => {
  it("passages et sources, l'aide devient une source « faq »", async () => {
    const r = await call(searchKnowledgeTool, { question: "comment exporter mes données" });
    expect(r.data.found).toBe(true);
    expect(r.data.passages[0]).toMatchObject({ kind: "help", url: "/compte" });
    expect(r.sources[0]).toMatchObject({ kind: "faq", url: "/compte" });
  });
  it("infos pratiques d'un jeu : trouvées avec les mots des joueurs, une seule source par jeu, sans date", async () => {
    const r = await call(searchKnowledgeTool, { question: "comment installer lumiraw" });
    expect(r.data.passages[0].excerpt).toContain("mode développeur");
    const lumiraw = r.sources.filter((s) => s.title.startsWith("Lumiraw"));
    expect(lumiraw).toEqual([{ kind: "game", title: "Lumiraw", url: "/jeux/lumiraw", citedBy: ["Lumiraw"] }]);
  });
  it("rien de pertinent : found false, aucune source", async () => {
    const r = await call(searchKnowledgeTool, { question: "capitale de la France" });
    expect(r.data).toEqual({ found: false, passages: [] });
    expect(r.sources).toEqual([]);
  });
  it("question trop longue refusée", async () => {
    expect((await call(searchKnowledgeTool, { question: "a".repeat(301) })).error).toBe("invalid_input");
  });
});

describe("startGuidedTour", () => {
  it("ne lit rien et demande la visite « user »", async () => {
    const r = await call(startGuidedTour, {});
    expect(r.data).toEqual({ started: true });
    expect(r.clientAction).toEqual({ type: "start_tour", tour: "user" });
    expect(r.sources).toEqual([]);
  });
});

describe("outils joueur", () => {
  it("getMyPreregistrations : abonnements du compte (par player_id) et jeux liés", async () => {
    const r = await call(getMyPreregistrations, {}, player(world.playerA));
    expect(r.data.subscriptions).toEqual([
      { list: "newsletter", name: "newsletter du studio", confirmed: true, requestedOn: "2026-12-02", confirmedOn: "2026-12-02" },
      { list: "game", name: "Étoile Noire", confirmed: false, requestedOn: "2026-12-02", confirmedOn: null },
    ]);
    expect(r.data.linkedGames).toEqual([{ game: "Ascendrya", linkedAt: "2026-12-03" }]);
    expect(r.sources).toEqual([expect.objectContaining({ kind: "account", url: "/compte" })]);
  });
  it("getMySaves : métadonnées seulement (jeu, emplacement, version, date, taille)", async () => {
    const r = await call(getMySaves, {}, player(world.playerA), "en");
    expect(r.data.saves).toEqual([
      { game: "Ascendrya", slot: 0, version: 3, updatedAt: "2026-12-04T12:00:00.000Z", sizeBytes: Buffer.byteLength(JSON.stringify({ secret: "DONNEE-SECRETE-DE-SAUVEGARDE" })) },
      { game: "Ascendrya", slot: 2, version: 1, updatedAt: "2026-12-04T12:00:00.000Z", sizeBytes: Buffer.byteLength(JSON.stringify({ secret: "DONNEE-SECRETE-DE-SAUVEGARDE", n: 2 })) },
    ]);
    expect(r.sources[0]).toMatchObject({ url: "/en/compte", title: "My account" });
  });
  it("un jeu supprimé de la publication n'est pas nommé dans les sauvegardes ni les liens", async () => {
    // Le joueur A a une sauvegarde pour « jeu-secret » (non publié) : elle n'apparaît pas.
    const r = await call(getMySaves, {}, player(world.playerA));
    expect(JSON.stringify(r.data)).not.toMatch(/Secret|jeu-secret/);
  });
});
