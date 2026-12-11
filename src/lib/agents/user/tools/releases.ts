import { z } from "zod";
import { defineTool } from "../../core/tool";
import { gameSource, GAME_NOT_FOUND, listPublicReleases, releaseNotes, releaseSource, resolveGame } from "./shared";

const gameField = z.string().trim().min(1).max(80).describe("Nom ou identifiant du jeu, par exemple « Ascendrya ».");

const SUMMARY_CHARS = 300;
export const CHANGELOG_CHARS = 1500;
const CHANGELOG_DEFAULT_COUNT = 3;

export const getLatestRelease = defineTool({
  name: "getLatestRelease",
  description:
    "Dernière version publiée d'un jeu du studio : numéro de version, nom, date et résumé court des notes de version. " +
    "À appeler quand la personne demande la dernière version, la dernière mise à jour ou la date de sortie d'un jeu. " +
    "Pour le détail des changements, utilise getChangelog.",
  input: z.object({ game: gameField }),
  access: "public",
  async run(input, ctx) {
    const resolved = await resolveGame(ctx.db, input.game);
    if (!resolved.found) return GAME_NOT_FOUND(resolved.candidates);
    const { game } = resolved;
    const [latest] = await listPublicReleases(ctx.db, game.id, 1);
    if (!latest) return { data: { found: true, game: game.name, latest: null }, sources: [gameSource(game)] };
    return {
      data: {
        found: true,
        game: game.name,
        latest: {
          version: latest.tag,
          name: latest.name,
          publishedAt: latest.publishedAt.toISOString().slice(0, 10),
          summary: releaseNotes(latest.bodyMarkdown, SUMMARY_CHARS).text,
        },
      },
      sources: [releaseSource(game, latest)],
    };
  },
});

export const getChangelog = defineTool({
  name: "getChangelog",
  description:
    "Notes de version d'un jeu du studio : celles d'une version précise si `version` est donné (par exemple « 1.2.0 »), " +
    "sinon celles des 3 dernières versions publiées. À appeler quand la personne demande ce qui a changé, les nouveautés ou le changelog.",
  input: z.object({
    game: gameField,
    version: z.string().trim().min(1).max(40).optional().describe("Numéro de version, avec ou sans « v » (« 1.2.0 » ou « v1.2.0 »)."),
  }),
  access: "public",
  async run(input, ctx) {
    const resolved = await resolveGame(ctx.db, input.game);
    if (!resolved.found) return GAME_NOT_FOUND(resolved.candidates);
    const { game } = resolved;
    const rows = await listPublicReleases(ctx.db, game.id, 100);
    const wanted = input.version?.trim().toLowerCase().replace(/^v/, "");
    const chosen = wanted ? rows.filter((r) => r.tag.toLowerCase().replace(/^v/, "") === wanted).slice(0, 1) : rows.slice(0, CHANGELOG_DEFAULT_COUNT);
    if (chosen.length === 0) {
      return {
        data: { found: true, game: game.name, releases: [], ...(wanted ? { versionFound: false, availableVersions: rows.slice(0, 10).map((r) => r.tag) } : {}) },
        sources: [gameSource(game)],
      };
    }
    return {
      data: {
        found: true,
        game: game.name,
        releases: chosen.map((r) => {
          const notes = releaseNotes(r.bodyMarkdown, CHANGELOG_CHARS);
          return { version: r.tag, name: r.name, publishedAt: r.publishedAt.toISOString().slice(0, 10), notes: notes.text, truncated: notes.truncated };
        }),
      },
      sources: chosen.map((r) => releaseSource(game, r)),
    };
  },
});
