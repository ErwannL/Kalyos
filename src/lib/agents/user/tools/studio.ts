import { z } from "zod";
import { GAME_STATUSES } from "@/db/schema";
import { listPublishedGames } from "@/lib/content/games";
import { getPressSettings } from "@/lib/content/press";
import { isContactToComplete, publicGameUrl } from "../../knowledge/documents";
import { searchKnowledge as searchPassages } from "../../knowledge/search";
import { markdownToPlain, truncateText } from "../../knowledge/text";
import type { Source } from "../../core/protocol";
import { defineTool } from "../../core/tool";
import { gameSource, githubSource, internalSource, publicRepoUrl } from "./shared";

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

export const listProjects = defineTool({
  name: "listProjects",
  description:
    `Jeux et projets publiés du studio, avec nom, accroche, genre, statut (${GAME_STATUSES.map((s) => `« ${s} »`).join(", ")}) et lien public éventuel. ` +
    "Donne aussi le lien GitHub public du projet (githubUrl) quand le studio l'affiche ; sinon githubUrl vaut null et tu ne donnes aucun lien GitHub. " +
    "À appeler quand la personne demande quels jeux ou projets existent, ce qui est en développement ou ce qui est à venir. `status` filtre par statut.",
  input: z.object({ status: z.enum(GAME_STATUSES).optional().describe("« en-cours » : jeux en développement ; « en-projet » : projets à venir ; « sorti » (s'il existe) : jeux sortis.") }),
  access: "public",
  async run(input, ctx) {
    const all = await listPublishedGames(ctx.db);
    const rows = (input.status ? all.filter((g) => g.status === input.status) : all).slice(0, 20);
    // Contrôle refait à chaque appel (un nouvel audit peut retirer le lien à tout moment) ; jamais de cache.
    const githubUrls = await Promise.all(rows.map((g) => publicRepoUrl(ctx.db, g)));
    const projects = rows.map((g, i) => ({
      name: g.name,
      status: g.status,
      // Un projet provisoire n'est pas encore dévoilé : la page presse n'en montre pas l'accroche, nous non plus.
      announced: !g.placeholder,
      pitch: g.placeholder ? null : g.pitch,
      genre: g.placeholder ? null : g.genre,
      url: publicGameUrl(g.externalUrl),
      githubUrl: githubUrls[i]!,
    }));
    const sources: Source[] = rows.map(gameSource);
    rows.forEach((g, i) => {
      const url = githubUrls[i];
      if (url) sources.push(githubSource(ctx.lang, g.name, url));
    });
    return { data: { count: projects.length, projects }, sources };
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
    const sources: Source[] = [];
    for (const p of passages) {
      const key = `${p.title}|${p.url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      sources.push({ kind: p.kind === "help" ? "faq" : p.kind === "press" ? "page" : p.kind, title: p.title, url: p.url, ...(p.updatedAt ? { updatedAt: p.updatedAt } : {}) });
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
