import { z } from "zod";
import { listPublishedGames } from "@/lib/content/games";
import { sameVersion } from "@/lib/game-updates";
import { defineTool } from "../../core/tool";
import { gameSource, GAME_NOT_FOUND, gameVersions, ifCited, listVersions, parisDay, releaseNotes, resolveGame, versionSource, type KnownVersion } from "./shared";

const gameField = z.string().trim().min(1).max(80).describe("Nom ou identifiant du jeu, par exemple « Ascendrya ».");

const SUMMARY_CHARS = 300;
export const CHANGELOG_CHARS = 1500;
const CHANGELOG_DEFAULT_COUNT = 3;
const MAX_GAMES = 20;

const heading = (v: KnownVersion) => ({ version: v.version, name: v.name, publishedAt: v.publishedAt ? parisDay(v.publishedAt) : null });
const latestData = (v: KnownVersion | null) => (v ? { ...heading(v), summary: releaseNotes(v.notes, SUMMARY_CHARS).text } : null);

export const getLatestRelease = defineTool({
  name: "getLatestRelease",
  description:
    "Dernière mise à jour des jeux du studio : numéro de version, date (heure de Paris), titre et résumé quand ils existent. " +
    "Avec `game` : ce jeu. Sans `game` : tous les jeux d'un coup, du plus récemment mis à jour au plus ancien. " +
    "À appeler pour toute question sur une version, une date de mise à jour ou le jeu mis à jour le plus récemment. " +
    "`version` null : le projet n'a pas de numéro de version, donne seulement la date. `latest` null : version inconnue pour l'instant. " +
    "Pour le détail des changements, utilise getChangelog.",
  input: z.object({ game: gameField.optional().describe("Nom ou identifiant du jeu. À omettre si la question porte sur tous les jeux.") }),
  access: "public",
  async run(input, ctx) {
    if (input.game === undefined) {
      const games = (await listPublishedGames(ctx.db)).filter((g) => !g.placeholder).slice(0, MAX_GAMES);
      const versions = await listVersions(ctx.db, games, 1);
      const rows = games
        .map((game) => ({ game, latest: versions.get(game.id)?.latest ?? null }))
        .sort((a, b) => (b.latest?.publishedAt?.getTime() ?? 0) - (a.latest?.publishedAt?.getTime() ?? 0));
      return {
        data: { games: rows.map((r) => ({ game: r.game.name, latest: r.latest ? heading(r.latest) : null })) },
        sources: rows.map((r) => ifCited(r.latest ? versionSource(ctx.lang, r.game, r.latest) : gameSource(ctx.lang, r.game), r.game.name)),
      };
    }
    const resolved = await resolveGame(ctx.db, input.game);
    if (!resolved.found) return GAME_NOT_FOUND(resolved.candidates);
    const { game } = resolved;
    const { latest } = await gameVersions(ctx.db, game);
    return {
      data: { found: true, game: game.name, latest: latestData(latest) },
      sources: [latest ? versionSource(ctx.lang, game, latest) : gameSource(ctx.lang, game)],
    };
  },
});

export const getChangelog = defineTool({
  name: "getChangelog",
  description:
    "Nouveautés d'un jeu du studio : celles d'une version précise si `version` est donné (par exemple « 1.2.0 »), " +
    "sinon celles des 3 dernières versions. À appeler quand la personne demande ce qui a changé, les nouveautés ou le changelog. " +
    "`name` résume les nouveautés de la version, `notes` en donne le détail : si `notes` est vide, `name` suffit pour répondre. " +
    "Si les deux manquent, donne la version et la date, et dis que le détail n'est pas publié.",
  input: z.object({
    game: gameField,
    version: z.string().trim().min(1).max(40).optional().describe("Numéro de version, avec ou sans « v » (« 1.2.0 » ou « v1.2.0 »)."),
  }),
  access: "public",
  async run(input, ctx) {
    const resolved = await resolveGame(ctx.db, input.game);
    if (!resolved.found) return GAME_NOT_FOUND(resolved.candidates);
    const { game } = resolved;
    const { latest, all } = await gameVersions(ctx.db, game);
    const wanted = input.version;
    const chosen = wanted ? all.filter((v) => sameVersion(v.version!, wanted)).slice(0, 1) : all.slice(0, CHANGELOG_DEFAULT_COUNT);
    if (chosen.length === 0) {
      return {
        data: {
          found: true,
          game: game.name,
          releases: [],
          latest: latest ? heading(latest) : null,
          ...(wanted ? { versionFound: false, availableVersions: all.slice(0, 10).map((v) => v.version) } : {}),
        },
        sources: [latest ? versionSource(ctx.lang, game, latest) : gameSource(ctx.lang, game)],
      };
    }
    return {
      data: {
        found: true,
        game: game.name,
        releases: chosen.map((v) => {
          const notes = releaseNotes(v.notes, CHANGELOG_CHARS);
          return { ...heading(v), notes: notes.text, truncated: notes.truncated };
        }),
      },
      sources: chosen.map((v) => versionSource(ctx.lang, game, v)),
    };
  },
});
