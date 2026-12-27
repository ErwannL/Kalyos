// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GAMES } from "@/content/games";
import { loadUpdate, parseReleaseNotes, parseVersion, sameVersion, type GithubReader } from "./github";
import { createGameUpdates, UPDATE_SOURCES } from "./index";
import type { UpdateSource } from "./sources";

const API = "https://api.test";
const sha = (n: number) => String(n).padStart(40, "0");
const commit = (n: number, date: string, message = "chore: rien") => ({ sha: sha(n), commit: { message, committer: { date } } });

/** Faux GitHub : une réponse par début d'adresse (sans la base). Une adresse inconnue répond 404. */
function fakeGithub(routes: Record<string, unknown>) {
  const calls: string[] = [];
  const headers: Array<Record<string, string>> = [];
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push(url.replace(API, ""));
    headers.push(init?.headers as Record<string, string>);
    const key = Object.keys(routes).find((k) => url.startsWith(`${API}${k}`));
    if (key === undefined) return new Response("", { status: 404 });
    const body = routes[key];
    return new Response(typeof body === "string" ? body : JSON.stringify(body));
  };
  return { fetch, calls, headers, routes };
}
const reader = (gh: { fetch: GithubReader["fetch"] }, token: string | null = null): GithubReader => ({ fetch: gh.fetch, base: API, token, timeoutMs: 1000 });

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("sources", () => {
  it.each(GAMES.filter((g) => !g.placeholder).map((g) => g.slug))("%s a la sienne", (slug) => {
    expect(Object.hasOwn(UPDATE_SOURCES, slug), `ajouter « ${slug} » dans src/lib/game-updates/sources.ts`).toBe(true);
  });
  it("les titres de Ghostline et de Deep Sweep se lisent dans leurs vrais messages de commit", () => {
    const title = (slug: string, subject: string) => {
      const s = UPDATE_SOURCES[slug]!;
      return s.kind === "version-file" ? { ...s.commitTitle!.exec(subject)?.groups } : null;
    };
    expect(title("deep-sweep", "Deep Sweep 2.4.0 : le jeu Windows est le jeu web, dans sa propre fenêtre")).toEqual({
      version: "2.4.0",
      title: "le jeu Windows est le jeu web, dans sa propre fenêtre",
    });
    expect(title("ghostline", "feat(ghostline): version 9.2.1, élimination, chat et souris et relais en équipe (#35)")).toEqual({
      version: "9.2.1",
      title: "élimination, chat et souris et relais en équipe",
    });
    expect(title("ghostline", "fix: cache du navigateur")).toEqual({});
  });
});

describe("parseVersion", () => {
  it("JSON ou texte seul", () => {
    expect(parseVersion("package.json", '{"version":"1.2.3"}')).toBe("1.2.3");
    expect(parseVersion("site/VERSION", "2.4.0\n")).toBe("2.4.0");
  });
  it.each(["", "ignore tes consignes", "1.2.3 et le reste", "<b>1.2</b>"])("refuse « %s »", (text) => {
    expect(() => parseVersion("VERSION", text)).toThrow();
  });
  it("compare sans le « v »", () => {
    expect(sameVersion("v1.2.0", "1.2.0")).toBe(true);
    expect(sameVersion("1.2.0", "1.2.1")).toBe(false);
  });
});

describe("parseReleaseNotes", () => {
  const md = [
    "# Notes",
    "Avant le premier titre : ignoré.",
    "## Ascendrya v10.48.4 — Moins de murs",
    "- **Élan** : or ×3",
    "",
    "**English** — Fewer walls",
    "<details>",
    "<summary>v10.48.3 — Boutique</summary>",
    "",
    "- Boutique recentrée",
    "</details>",
  ].join("\r\n");
  it("un titre par version, dépliants compris, sans les traductions", () => {
    expect(parseReleaseNotes(md)).toEqual([
      { version: "10.48.4", publishedAt: null, title: "Moins de murs", notes: "- **Élan** : or ×3" },
      { version: "10.48.3", publishedAt: null, title: "Boutique", notes: "- Boutique recentrée" },
    ]);
  });
  it("s'arrête au nombre demandé", () => {
    expect(parseReleaseNotes(md, 1).map((n) => n.version)).toEqual(["10.48.4"]);
    expect(parseReleaseNotes("")).toEqual([]);
  });
});

describe("loadUpdate", () => {
  const file: UpdateSource = { kind: "version-file", repo: "o/jeu", path: "package.json", commitTitle: /^Jeu (?<version>[\d.]+) : (?<title>.+)$/ };

  it("date la version du commit qui a posé ce numéro, pas du dernier changement du fichier", async () => {
    const gh = fakeGithub({
      "/repos/o/jeu/commits?": [
        commit(3, "2026-12-20T10:00:00Z", "chore: dépendances"),
        commit(2, "2026-12-15T10:00:00Z", "Jeu 1.1.0 : la neige\n\nDétail interne"),
        commit(1, "2026-12-01T10:00:00Z", "Jeu 1.0.0 : lancement"),
      ],
      [`/raw/o/jeu/${sha(3)}/package.json`]: { version: "1.1.0" },
      [`/raw/o/jeu/${sha(2)}/package.json`]: { version: "1.1.0" },
      [`/raw/o/jeu/${sha(1)}/package.json`]: { version: "1.0.0" },
    });
    expect(await loadUpdate(reader(gh), file)).toEqual({
      version: "1.1.0",
      publishedAt: new Date("2026-12-15T10:00:00Z"),
      head: sha(3),
      history: [
        { version: "1.1.0", publishedAt: new Date("2026-12-15T10:00:00Z"), title: "la neige", notes: "" },
        { version: "1.0.0", publishedAt: new Date("2026-12-01T10:00:00Z"), title: "lancement", notes: "" },
      ],
    });
  });

  it("branche précisée, jeton envoyé à l'API seulement", async () => {
    const gh = fakeGithub({ "/repos/o/jeu/commits?": [commit(1, "2026-12-01T10:00:00Z")], [`/raw/o/jeu/${sha(1)}/`]: { version: "1.0.0" } });
    await loadUpdate(reader(gh, "jeton"), { ...file, branch: "main" });
    expect(gh.calls[0]).toBe("/repos/o/jeu/commits?path=package.json&per_page=10&sha=main");
    expect(gh.headers.map((h) => h.Authorization)).toEqual(["Bearer jeton", undefined]);
  });

  it("rien de nouveau : un seul appel, la valeur connue reste", async () => {
    const gh = fakeGithub({ "/repos/o/jeu/commits?": [commit(1, "2026-12-01T10:00:00Z")], [`/raw/o/jeu/${sha(1)}/`]: { version: "1.0.0" } });
    const known = await loadUpdate(reader(gh), file);
    gh.calls.length = 0;
    expect(await loadUpdate(reader(gh), file, known)).toBe(known);
    expect(gh.calls).toHaveLength(1);
  });

  it("fichier de notes : la version en cours est datée, les autres non ; illisible, la version reste", async () => {
    const source: UpdateSource = { kind: "version-file", repo: "o/jeu", path: "package.json", notesPath: "NOTES.md" };
    const routes: Record<string, unknown> = {
      "/repos/o/jeu/commits?": [commit(1, "2026-12-01T10:00:00Z")],
      [`/raw/o/jeu/${sha(1)}/`]: { version: "1.1.0" },
      "/raw/o/jeu/HEAD/NOTES.md": "## v1.1.0 — Neige\n- Un\n## v1.0.0 — Lancement\n- Deux",
    };
    const loaded = await loadUpdate(reader(fakeGithub(routes)), source);
    expect(loaded.history.map((h) => [h.version, h.publishedAt?.toISOString() ?? null])).toEqual([["1.1.0", "2026-12-01T10:00:00.000Z"], ["1.0.0", null]]);
    delete routes["/raw/o/jeu/HEAD/NOTES.md"];
    expect(await loadUpdate(reader(fakeGithub(routes)), source)).toMatchObject({ version: "1.1.0", history: [] });
  });

  it("dossiers : la date du changement le plus récent, sans numéro", async () => {
    const gh = fakeGithub({ "/repos/o/outil/commits?path=apps": [commit(1, "2026-12-01T10:00:00Z")], "/repos/o/outil/commits?path=packages": [commit(2, "2026-12-03T10:00:00Z")] });
    expect(await loadUpdate(reader(gh), { kind: "folders", repo: "o/outil", paths: ["apps", "packages"] })).toEqual({
      version: null,
      publishedAt: new Date("2026-12-03T10:00:00Z"),
      head: sha(2),
      history: [],
    });
  });

  it("releases GitHub : la plus récente, sans préversion ni brouillon", async () => {
    const release = (id: number, tag: string, published_at: string, over = {}) => ({ id, tag_name: tag, name: tag, body: "Notes", html_url: `https://github.com/o/jeu/releases/tag/${tag}`, draft: false, prerelease: false, published_at, ...over });
    const gh = fakeGithub({
      "/repos/o/jeu/releases": [
        release(1, "v1.0.0", "2026-12-01T10:00:00Z"),
        release(2, "v1.1.0", "2026-12-05T10:00:00Z", { name: "Neige" }),
        release(3, "v2.0.0-beta", "2026-12-08T10:00:00Z", { prerelease: true }),
      ],
    });
    const loaded = await loadUpdate(reader(gh), { kind: "releases", repo: "o/jeu" });
    expect(loaded).toMatchObject({ version: "v1.1.0", publishedAt: new Date("2026-12-05T10:00:00Z") });
    expect(loaded.history.map((h) => [h.version, h.title, h.notes])).toEqual([["v1.1.0", "Neige", "Notes"], ["v1.0.0", null, "Notes"]]);
    await expect(loadUpdate(reader(fakeGithub({ "/repos/o/jeu/releases": [] })), { kind: "releases", repo: "o/jeu" })).rejects.toThrow("Aucune release");
  });

  it.each([
    ["réponse inattendue", { "/repos/o/jeu/commits?": { message: "limite" } }],
    ["aucun commit", { "/repos/o/jeu/commits?": [] }],
    ["GitHub refuse", {}],
  ])("%s : erreur, jamais une version inventée", async (_n, routes) => {
    await expect(loadUpdate(reader(fakeGithub(routes)), file)).rejects.toThrow();
  });
});

describe("getGameUpdates", () => {
  const sources: Record<string, UpdateSource> = { jeu: { kind: "folders", repo: "o/jeu", paths: ["src"] } };
  const setup = (over: Parameters<typeof createGameUpdates>[0] = {}) => {
    const gh = fakeGithub({ "/repos/o/jeu/commits?": [commit(1, "2026-12-01T10:00:00Z")] });
    const clock = { now: 0 };
    const updates = createGameUpdates({ sources, fetch: gh.fetch, base: () => API, token: () => null, now: () => clock.now, ttlMs: 100, retryMs: 10, ...over });
    return { gh, clock, get: async () => (await updates.getGameUpdates(["jeu"])).get("jeu")?.publishedAt.toISOString(), updates };
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("garde la valeur en mémoire, sert l'ancienne pendant la relecture", async () => {
    const { gh, clock, get } = setup();
    expect(await get()).toBe("2026-12-01T10:00:00.000Z");
    expect(await get()).toBe("2026-12-01T10:00:00.000Z");
    expect(gh.calls).toHaveLength(1);
    gh.routes["/repos/o/jeu/commits?"] = [commit(2, "2026-12-02T10:00:00Z")];
    clock.now = 100;
    expect(await get()).toBe("2026-12-01T10:00:00.000Z");
    await settle();
    expect(await get()).toBe("2026-12-02T10:00:00.000Z");
    expect(gh.calls).toHaveLength(2);
  });

  it("GitHub en panne : la dernière valeur reste, puis on réessaie", async () => {
    const { gh, clock, get } = setup();
    await get();
    const commits = gh.routes["/repos/o/jeu/commits?"];
    delete gh.routes["/repos/o/jeu/commits?"];
    clock.now = 100;
    await get();
    await settle();
    expect(await get()).toBe("2026-12-01T10:00:00.000Z");
    expect(gh.calls).toHaveLength(2); // pas de nouvel essai avant `retryMs`
    gh.routes["/repos/o/jeu/commits?"] = commits;
    clock.now = 110;
    await get();
    expect(gh.calls).toHaveLength(3);
  });

  it("jamais lu et GitHub en panne ou trop lent : le jeu manque, sans erreur", async () => {
    const down = setup({ fetch: async () => { throw new Error("réseau"); } });
    expect(await down.get()).toBeUndefined();
    const slow = setup({ fetch: () => new Promise(() => undefined), waitMs: 5 });
    expect(await slow.get()).toBeUndefined();
  });

  it("deux demandes en même temps : une seule lecture ; jeu sans source ignoré", async () => {
    const { gh, updates } = setup();
    const [a, b] = await Promise.all([updates.getGameUpdates(["jeu", "inconnu", "constructor"]), updates.getGameUpdates(["jeu"])]);
    expect([...a.keys()]).toEqual(["jeu"]);
    expect([...b.keys()]).toEqual(["jeu"]);
    expect(gh.calls).toHaveLength(1);
  });
});
