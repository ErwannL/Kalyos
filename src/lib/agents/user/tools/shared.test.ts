// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { recordAudit } from "@/lib/github-audit/store";
import { publicRepoUrl } from "./shared";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});

const REPO = "kalyos-e2e/demo";
const URL = `https://github.com/${REPO}`;
const game = (over: Partial<{ githubRepo: string | null; githubLinkPublic: boolean; placeholder: boolean }> = {}) => ({
  githubRepo: REPO as string | null,
  githubLinkPublic: true,
  placeholder: false,
  ...over,
});
const accept = (at: string, repo = REPO) => recordAudit(db, { repo, verdict: "accepte", reasons: [], report: "", trigger: "manuel" }, new Date(at));
const refuse = (at: string, repo = REPO) =>
  recordAudit(db, { repo, verdict: "refuse", reasons: [{ code: "secret", detail: "test" }], report: "", trigger: "release" }, new Date(at));

describe("publicRepoUrl", () => {
  it("dernier audit accepté, case cochée : l'adresse du repo, rien d'autre", async () => {
    await accept("2026-12-01T10:00:00Z");
    expect(await publicRepoUrl(db, game())).toBe(URL);
  });

  it("case décochée : jamais de lien, même avec un audit accepté", async () => {
    await accept("2026-12-01T10:00:00Z");
    expect(await publicRepoUrl(db, game({ githubLinkPublic: false }))).toBeNull();
  });

  it("pas de repo saisi : null", async () => {
    await accept("2026-12-01T10:00:00Z");
    expect(await publicRepoUrl(db, game({ githubRepo: null }))).toBeNull();
    expect(await publicRepoUrl(db, game({ githubRepo: "" }))).toBeNull();
  });

  it("aucun audit : null", async () => {
    expect(await publicRepoUrl(db, game())).toBeNull();
  });

  it("audit refusé seul : null", async () => {
    await refuse("2026-12-01T10:00:00Z");
    expect(await publicRepoUrl(db, game())).toBeNull();
  });

  it("audit refusé arrivé après un audit accepté : null ; puis un accepté plus récent le rend", async () => {
    await accept("2026-12-01T10:00:00Z");
    await refuse("2026-12-02T10:00:00Z");
    expect(await publicRepoUrl(db, game())).toBeNull();
    await accept("2026-12-03T10:00:00Z");
    expect(await publicRepoUrl(db, game())).toBe(URL);
  });

  it("l'audit d'un autre repo ne compte pas", async () => {
    await accept("2026-12-01T10:00:00Z", "kalyos-e2e/autre");
    expect(await publicRepoUrl(db, game())).toBeNull();
  });

  it("repo écrit avec une autre casse : même audit, adresse telle que saisie sur le jeu", async () => {
    await accept("2026-12-01T10:00:00Z", "Kalyos-E2E/Demo");
    expect(await publicRepoUrl(db, game())).toBe(URL);
    expect(await publicRepoUrl(db, game({ githubRepo: "KALYOS-E2E/DEMO" }))).toBe("https://github.com/KALYOS-E2E/DEMO");
    await refuse("2026-12-02T10:00:00Z", "KALYOS-E2E/demo");
    expect(await publicRepoUrl(db, game())).toBeNull();
  });

  it("jeu provisoire : jamais de lien, même si toutes les autres conditions sont réunies", async () => {
    await accept("2026-12-01T10:00:00Z");
    expect(await publicRepoUrl(db, game({ placeholder: true }))).toBeNull();
  });

  it("repo mal formé en base : null (aucune adresse fabriquée)", async () => {
    for (const bad of ["../etc/passwd", "a/b/c", "http://evil.example.com/x", "pas un repo"]) {
      expect(await publicRepoUrl(db, game({ githubRepo: bad })), bad).toBeNull();
    }
  });

  it("erreur de base : null, la fonction ne lève jamais", async () => {
    // Faux client : toute requête échoue (le type Db complet n'a pas d'intérêt ici).
    const broken = { select: () => { throw new Error("base inaccessible"); } } as unknown as Db;
    await expect(publicRepoUrl(broken, game())).resolves.toBeNull();
    const closed = await createTestDb();
    closed.$client.close();
    await expect(publicRepoUrl(closed, game())).resolves.toBeNull();
  });

  it("aucun cache : le contrôle suit chaque nouvel audit", async () => {
    await accept("2026-12-01T10:00:00Z");
    expect(await publicRepoUrl(db, game())).toBe(URL);
    await refuse("2026-12-02T10:00:00Z");
    expect(await publicRepoUrl(db, game())).toBeNull();
  });
});
