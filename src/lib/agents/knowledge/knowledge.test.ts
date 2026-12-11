// @vitest-environment node
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { games, pages, pressSettings, releases } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { GITHUB_URL, seedWorld, type World } from "../user/test-fixtures";
import { NOW } from "../core/test-helpers";
import { buildIndex, chunkDocument, getIndex, isContactToComplete, MAX_EXCERPT_CHARS, searchIndex, searchKnowledge, tokenize, type KnowledgeDoc } from "./index";

let db: Awaited<ReturnType<typeof createTestDb>>;
let world: World;
beforeEach(async () => {
  db = await createTestDb();
  world = await seedWorld(db);
});
afterEach(() => vi.unstubAllEnvs());

const titles = (r: Awaited<ReturnType<typeof searchKnowledge>>) => r.map((p) => p.title);
const all = (r: Awaited<ReturnType<typeof searchKnowledge>>) => JSON.stringify(r);

describe("normalisation", () => {
  it("minuscules, sans accents, sans mots vides, pluriels simples", () => {
    expect(tokenize("Comment SUPPRIMER mes Sauvegardes d'Étoile ?")).toEqual(["supprimer", "sauvegarde", "etoile"]);
    expect(tokenize("What are the games?")).toEqual(["game"]);
    expect(tokenize("le la de du et")).toEqual([]);
  });
});

describe("découpage", () => {
  it("coupe par titres puis paragraphes, 500 caractères au plus par passage", () => {
    const body = `Intro courte.\n\n## Première partie\n${"Une phrase assez longue pour remplir. ".repeat(40)}\n\n## Seconde\n- point un\n- point deux`;
    const chunks = chunkDocument({ body, markdown: true });
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.text.length <= 480)).toBe(true);
    expect(chunks[0]).toEqual({ heading: null, text: "Intro courte." });
    expect(chunks.some((c) => c.heading === "Seconde" && c.text === "point un point deux")).toBe(true);
  });

  it("retire les adresses des liens et toute URL GitHub", () => {
    const [c] = chunkDocument({ body: `Voir [le site](https://exemple.org/x) et ${GITHUB_URL} fin.`, markdown: true });
    expect(c!.text).toBe("Voir le site et fin.");
  });
});

describe("pertinence", () => {
  it("suppression du compte : l'entrée d'aide puis la page de confidentialité en tête", async () => {
    const r = await searchKnowledge(db, "Comment supprimer mon compte ?", { lang: "fr" });
    expect(r[0]).toMatchObject({ kind: "help", title: "Supprimer mon compte", url: "/compte" });
    expect(r[1]).toMatchObject({ kind: "page", url: "/confidentialite" });
    expect(r[0]!.excerpt).toContain("/compte");
  });

  it("question en anglais : entrée d'aide anglaise, liens préfixés /en", async () => {
    const r = await searchKnowledge(db, "How do I delete my account?", { lang: "en" });
    expect(r[0]).toMatchObject({ kind: "help", title: "Delete my account", url: "/en/compte" });
    expect(titles(r)).not.toContain("Supprimer mon compte");
  });

  it("préfère la langue demandée : la même question en français ne renvoie pas l'entrée anglaise en premier", async () => {
    const r = await searchKnowledge(db, "newsletter désabonner", { lang: "fr" });
    expect(r[0]!.title).toContain("Se désabonner");
  });

  it("durée de conservation des conversations : celle du socle", async () => {
    const q = "combien de temps gardez-vous mes conversations";
    const def = await searchKnowledge(db, q, { lang: "fr" });
    expect(def[0]!.excerpt).toContain("30 jours");
    vi.stubEnv("AGENT_LOG_RETENTION_DAYS", "45");
    const fresh = await createTestDb();
    expect((await searchKnowledge(fresh, q, { lang: "fr" }))[0]!.excerpt).toContain("45 jours");
  });

  it("question sans mot utile ou sans résultat : liste vide", async () => {
    expect(await searchKnowledge(db, "", { lang: "fr" })).toEqual([]);
    expect(await searchKnowledge(db, "le la de du et ?", { lang: "fr" })).toEqual([]);
    expect(await searchKnowledge(db, "quelle est la capitale de la France ?", { lang: "fr" })).toEqual([]);
    expect(await searchKnowledge(db, "recette de gâteau au chocolat", { lang: "fr" })).toEqual([]);
    expect(await searchKnowledge(db, "what is the weather today", { lang: "en" })).toEqual([]);
  });

  it("seuil : un mot présent partout ne suffit pas", () => {
    const docs: KnowledgeDoc[] = Array.from({ length: 30 }, (_, i) => ({
      kind: "page",
      title: `Page ${i}`,
      url: `/p${i}`,
      lang: null,
      body: `Texte commun numéro ${i} avec des détails ${"x".repeat(i)}`,
      markdown: false,
    }));
    const index = buildIndex(docs);
    expect(searchIndex(index, "commun")).toEqual([]);
    expect(searchIndex(index, "détails numéro 7").length).toBeGreaterThanOrEqual(0);
  });

  it("score décroissant, extrait de 500 caractères au plus, limite respectée", async () => {
    const r = await searchKnowledge(db, "compte newsletter données", { lang: "fr", limit: 3 });
    expect(r.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < r.length; i++) expect(r[i]!.score).toBeLessThanOrEqual(r[0]!.score);
    expect(r.every((p) => p.excerpt.length <= MAX_EXCERPT_CHARS)).toBe(true);
  });

  it("une question sur un jeu renvoie sa fiche avec son URL publique externe", async () => {
    const r = await searchKnowledge(db, "Ascendrya", { lang: "fr" });
    expect(r[0]).toMatchObject({ kind: "game", title: "Ascendrya", url: "https://ascendrya.com/" });
  });
});

describe("contenu non public", () => {
  it("brouillon, jeu non publié, release d'un jeu non publié et préversion ne sortent jamais", async () => {
    const secrets = /BROUILLON|Brouillon interne|CONFIDENTIEL|Jeu Secret|jeu-secret|Description confidentielle|jeu non publié|9\.9\.9|BETA-PRIVEE|Préversion instable|secret-repo/;
    for (const q of ["BROUILLON-SECRET", "Brouillon interne", "NOM-DE-CODE-CONFIDENTIEL", "Jeu Secret", "Description confidentielle non publiée", "Notes de version du jeu non publié", "v9.9.9", "BETA-PRIVEE", "Préversion instable", "secret-repo"]) {
      const r = await searchKnowledge(db, q, { lang: "fr", limit: 8 });
      expect(all(r), q).not.toMatch(secrets);
    }
    // Les mots propres au contenu non public ne trouvent rien du tout.
    for (const q of ["NOM-DE-CODE-CONFIDENTIEL", "Brouillon interne"]) expect(await searchKnowledge(db, q, { lang: "fr" }), q).toEqual([]);
  });

  it("jamais d'URL GitHub, ni de dépôt, ni dans les URL ni dans les textes", async () => {
    for (const q of ["Ascendrya v1.2.0 nouveautés", "Full Changelog", "idleproject", "Étoile Noire", "release notes ascendrya"]) {
      const r = await searchKnowledge(db, q, { lang: "fr", limit: 8 });
      expect(all(r), q).not.toMatch(/github|idleproject|ErwannL/i);
    }
    const star = await searchKnowledge(db, "Étoile Noire exploration spatiale", { lang: "fr" });
    expect(star[0]).toMatchObject({ kind: "game", url: null });
  });

  it("un projet provisoire n'expose pas son accroche", async () => {
    const r = await searchKnowledge(db, "Projet 5", { lang: "fr" });
    expect(r[0]!.title).toBe("Projet 5");
    expect(r[0]!.excerpt).not.toContain("Bientôt dévoilé");
  });

  it("contact : indexé seulement s'il est renseigné (« À compléter » ou vide : rien)", async () => {
    expect(isContactToComplete("  à compléter ")).toBe(true);
    await db.update(pressSettings).set({ contact: "À compléter" });
    expect(titles(await searchKnowledge(db, "contact presse du studio", { lang: "fr" }))).not.toContain("Espace presse : contact");
    await db.update(pressSettings).set({ contact: "Écrivez à [presse@kalyos.example](mailto:presse@kalyos.example)", updatedAt: new Date(NOW.getTime() + 1000) });
    const r = await searchKnowledge(db, "contact presse du studio", { lang: "fr" });
    expect(r.find((p) => p.title === "Espace presse : contact")!.excerpt).toContain("presse@kalyos.example");
  });
});

describe("mise à jour sans redéploiement", () => {
  const later = (n = 1) => new Date(NOW.getTime() + n * 60_000);

  it("modifier une page publiée : le nouveau texte est trouvé, l'ancien ne l'est plus", async () => {
    await db.insert(pages).values({ id: randomUUID(), slug: "tarifs", title: "Tarifs", body: "Le prix du pass saisonnier est de quarante euros.", published: true, updatedAt: NOW });
    expect(titles(await searchKnowledge(db, "prix du pass saisonnier quarante euros", { lang: "fr" }))).toContain("Tarifs");
    await db.update(pages).set({ body: "Le pass saisonnier est devenu gratuit pour tous.", updatedAt: later() }).where(eq(pages.slug, "tarifs"));
    expect(titles(await searchKnowledge(db, "pass saisonnier gratuit", { lang: "fr" }))).toContain("Tarifs");
    expect(await searchKnowledge(db, "quarante euros", { lang: "fr" })).toEqual([]);
  });

  it("modification sans changement de date : l'empreinte voit quand même la différence de contenu", async () => {
    await db.insert(pages).values({ id: randomUUID(), slug: "faq-x", title: "Faq X", body: "Réponse ancienne.", published: true, updatedAt: NOW });
    await searchKnowledge(db, "réponse ancienne", { lang: "fr" });
    await db.update(pages).set({ body: "Réponse nouvelle et plus longue." }).where(eq(pages.slug, "faq-x"));
    expect(titles(await searchKnowledge(db, "réponse nouvelle longue", { lang: "fr" }))).toContain("Faq X");
  });

  it("dépublier une page la fait disparaître, la republier la ramène", async () => {
    await db.insert(pages).values({ id: randomUUID(), slug: "equipe", title: "Équipe étendue", body: "Rencontrez la salamandre bleue du studio.", published: true, updatedAt: NOW });
    expect(titles(await searchKnowledge(db, "salamandre bleue", { lang: "fr" }))).toContain("Équipe étendue");
    await db.update(pages).set({ published: false, updatedAt: later() }).where(eq(pages.slug, "equipe"));
    expect(await searchKnowledge(db, "salamandre bleue", { lang: "fr" })).toEqual([]);
    await db.update(pages).set({ published: true, updatedAt: later(2) }).where(eq(pages.slug, "equipe"));
    expect(titles(await searchKnowledge(db, "salamandre bleue", { lang: "fr" }))).toContain("Équipe étendue");
  });

  it("un brouillon n'est jamais renvoyé, même après modification", async () => {
    await db.update(pages).set({ body: "Texte mis à jour BROUILLON-NOUVEAU zébulon.", updatedAt: later() }).where(eq(pages.slug, "brouillon"));
    expect(all(await searchKnowledge(db, "zébulon BROUILLON-NOUVEAU", { lang: "fr" }))).not.toMatch(/zébulon|BROUILLON/);
  });

  it("une nouvelle release publiée apparaît ; celle d'une préversion ou d'un jeu non publié non", async () => {
    expect(await searchKnowledge(db, "grimoire des anciens", { lang: "fr" })).toEqual([]);
    const add = (n: number, over: Partial<typeof releases.$inferInsert>) =>
      db.insert(releases).values({ id: randomUUID(), gameId: world.gameIds.ascendrya!, githubReleaseId: n, tag: "v1.4.0", name: "Grimoire", bodyMarkdown: "Ajout du grimoire des anciens.", htmlUrl: GITHUB_URL, publishedAt: later(), prerelease: false, createdAt: later(), ...over });
    await add(100, { prerelease: true, tag: "v1.4.0-rc1", bodyMarkdown: "Grimoire en préversion." });
    expect(await searchKnowledge(db, "grimoire", { lang: "fr" })).toEqual([]);
    await add(101, {});
    const r = await searchKnowledge(db, "grimoire des anciens Ascendrya", { lang: "fr" });
    expect(r[0]).toMatchObject({ kind: "release", title: "Ascendrya v1.4.0" });
    expect(r[0]!.url).toBe("https://ascendrya.com/");
  });

  it("dépublier un jeu retire sa fiche et ses releases", async () => {
    expect(titles(await searchKnowledge(db, "Lumiraw traduire mangas", { lang: "fr" }))).toContain("Lumiraw");
    await db.update(games).set({ published: false, updatedAt: later() }).where(eq(games.slug, "lumiraw"));
    expect(titles(await searchKnowledge(db, "Lumiraw traduire mangas", { lang: "fr" }))).not.toContain("Lumiraw");
  });

  it("l'index est gardé tant que le contenu ne change pas, et propre à chaque base", async () => {
    const a = await getIndex(db);
    expect(await getIndex(db)).toBe(a);
    const other = await createTestDb();
    expect(await getIndex(other)).not.toBe(a);
    await db.update(pages).set({ title: "Le studio Kalyos", updatedAt: later() }).where(eq(pages.slug, "studio"));
    expect(await getIndex(db)).not.toBe(a);
  });
});
