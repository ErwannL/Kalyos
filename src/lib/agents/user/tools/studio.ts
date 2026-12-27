import { z } from "zod";
import { GAME_FACTS } from "@/content/game-facts";
import { GAME_STATUSES } from "@/db/schema";
import { listPublishedGames } from "@/lib/content/games";
import { getPressSettings, isContactToComplete } from "@/lib/content/press";
import { gamePath, GAMES_PATH } from "../../knowledge/documents";
import { searchKnowledge as searchPassages } from "../../knowledge/search";
import { markdownToPlain, truncateText } from "../../knowledge/text";
import { localizePath } from "@/i18n/config";
import { defineTool } from "../../core/tool";
import type { ToolSource } from "../../core/types";
import { directGameUrl, gameSource, githubSource, ifCited, internalSource, listVersions, parisDay, publicRepoUrl } from "./shared";

const CONTACT_CHARS = 600;

export const getContactInfo = defineTool({
  name: "getContactInfo",
  description:
    "Contact que le site affiche publiquement pour joindre le studio (espace presse). À appeler quand la personne veut écrire au studio, " +
    "le joindre ou connaître une adresse. Si found vaut false, le studio n'a pas encore publié de contact : n'invente jamais d'adresse " +
    "et renvoie la personne vers la page indiquée en source.",
  input: z.object({}),
  access: "public",
  async run(_input, ctx) {
    const source = internalSource(ctx.lang, "page", ctx.lang === "fr" ? "Espace presse : contact" : "Press area: contact", "/presse");
    const press = await getPressSettings(ctx.db);
    const plain = isContactToComplete(press.contact) ? "" : markdownToPlain(press.contact);
    if (isContactToComplete(plain)) return { data: { found: false }, sources: [source] };
    return { data: { found: true, contact: truncateText(plain, CONTACT_CHARS) }, sources: [{ ...source, updatedAt: press.updatedAt.toISOString() }] };
  },
});

/** Infos pratiques courtes d'un jeu ; le détail (installation, commandes) est dans la base de connaissances. */
function practicalFacts(slug: string) {
  const f = Object.hasOwn(GAME_FACTS, slug) ? GAME_FACTS[slug] : undefined;
  return f ? { price: f.price, platforms: f.platforms, players: f.players?.text ?? null, account: f.account } : null;
}

export const listProjects = defineTool({
  name: "listProjects",
  description:
    `Jeux et projets publiés du studio, avec nom, accroche, genre, statut (${GAME_STATUSES.map((s) => `« ${s} »`).join(", ")}) et adresse de sa page sur le site (page), où se trouve le bouton pour jouer, télécharger ou se préinscrire. ` +
    "`directUrl` est l'adresse du jeu lui-même ou son site officiel, à donner seulement si la personne demande un lien direct ou le site officiel. " +
    "`allGamesPage` est la page qui présente tous les jeux, avec des filtres. " +
    "Donne aussi, quand c'est connu, les infos pratiques (`facts` : prix, plateformes, nombre de joueurs, compte nécessaire ou non) et la dernière mise à jour. " +
    "Donne aussi le lien GitHub public du projet (githubUrl) quand le studio l'affiche ; sinon githubUrl vaut null et tu ne donnes aucun lien GitHub. " +
    "À appeler quand la personne demande quels jeux existent ou sont en développement, cherche un jeu qui lui convient (gratuit, sur téléphone, sur Mac, à plusieurs, en ligne…) ou pose une question pratique sur un jeu. " +
    "Pour installer ou lancer un jeu, ses commandes ou un problème précis, utilise searchKnowledge. `status` filtre par statut.",
  input: z.object({ status: z.enum(GAME_STATUSES).optional().describe("« en-cours » : jeux en développement ; « en-projet » : projets à venir ; « sorti » (s'il existe) : jeux sortis.") }),
  access: "public",
  async run(input, ctx) {
    const all = await listPublishedGames(ctx.db);
    const rows = (input.status ? all.filter((g) => g.status === input.status) : all).slice(0, 20);
    // Contrôle refait à chaque appel (un nouvel audit peut retirer le lien à tout moment) ; jamais de cache.
    const [githubUrls, versions] = await Promise.all([Promise.all(rows.map((g) => publicRepoUrl(ctx.db, g))), listVersions(ctx.db, rows, 1)]);
    const latest = rows.map((g) => versions.get(g.id)?.latest ?? null);
    const projects = rows.map((g, i) => ({
      name: g.name,
      status: g.status,
      // Un projet provisoire n'est pas encore dévoilé : la page presse n'en montre pas l'accroche, nous non plus.
      announced: !g.placeholder,
      pitch: g.placeholder ? null : g.pitch,
      genre: g.placeholder ? null : g.genre,
      page: localizePath(ctx.lang, gamePath(g.slug)),
      directUrl: directGameUrl(g),
      githubUrl: githubUrls[i]!,
      facts: g.placeholder ? null : practicalFacts(g.slug),
      lastUpdate: latest[i] ? { version: latest[i]!.version, publishedAt: parisDay(latest[i]!.publishedAt!) } : null,
    }));
    const sources: ToolSource[] = rows.map((g, i) => ifCited(gameSource(ctx.lang, g, latest[i]), g.name));
    rows.forEach((g, i) => {
      // Un lien externe n'est cliquable dans la réponse que s'il est dans les sources.
      const direct = directGameUrl(g);
      if (direct) sources.push(ifCited({ kind: "site", title: ctx.lang === "fr" ? `${g.name} : lien direct` : `${g.name}: direct link`, url: direct }, direct));
      const url = githubUrls[i];
      if (url) sources.push(ifCited(githubSource(ctx.lang, g.name, url), url));
    });
    return { data: { count: projects.length, allGamesPage: localizePath(ctx.lang, GAMES_PATH), projects }, sources };
  },
});

export const searchKnowledgeTool = defineTool({
  name: "searchKnowledge",
  description:
    "Recherche dans le contenu public du site : pages (studio, mentions légales, confidentialité), jeux, notes de version, espace presse et aide " +
    "(créer un compte, se connecter, exporter ses données, supprimer son compte, newsletter et préinscriptions, sauvegardes cloud, conversations avec l'assistant). " +
    "À appeler pour toute question sur le studio, le site, le compte, les données personnelles ou les mentions légales qu'un autre outil ne couvre pas. " +
    "Pose la question en mots simples. Si found vaut false, aucune information ne répond : dis-le.",
  input: z.object({ question: z.string().trim().min(1).max(300).describe("La question de la personne, ou ses mots-clés.") }),
  access: "public",
  async run(input, ctx) {
    const passages = await searchPassages(ctx.db, input.question, { lang: ctx.lang, limit: 4, now: ctx.now });
    const seen = new Set<string>();
    const sources: ToolSource[] = [];
    for (const p of passages) {
      // Un jeu a un passage par sujet : une seule source par jeu, et seulement si la réponse en parle.
      const game = p.kind === "game" ? p.title.split(" — ")[0]! : null;
      const title = game ?? p.title;
      const key = `${title}|${p.url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const source = { kind: p.kind === "help" ? "faq" : p.kind === "press" ? "page" : p.kind, title, url: p.url, ...(p.updatedAt ? { updatedAt: p.updatedAt } : {}) };
      sources.push(game ? ifCited(source, game) : source);
    }
    return {
      data: {
        found: passages.length > 0,
        passages: passages.map((p) => ({ title: p.title, excerpt: p.excerpt, url: p.url, kind: p.kind, ...(p.updatedAt ? { updatedAt: p.updatedAt } : {}) })),
      },
      sources,
    };
  },
});
