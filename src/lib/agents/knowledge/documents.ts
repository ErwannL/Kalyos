/**
 * Documents de la base de connaissances : uniquement du contenu PUBLIÉ et public, avec les mêmes filtres que
 * `src/lib/content` (pages publiées, jeux publiés, espace presse) :
 * - jeu provisoire (`placeholder`) : nom, genre et statut seulement (la page presse ne montre pas son accroche) ;
 * - notes de version : releases des seuls jeux publiés, sans les préversions (le site n'annonce que la dernière version stable) ;
 * - jamais `releases.htmlUrl` ni `games.githubRepo` : ces colonnes ne sont même pas lues ; toute URL GitHub est retirée des textes.
 *   Le seul lien GitHub de l'assistant passe par l'outil `listProjects` (`publicRepoUrl`, mêmes règles que le site) : l'index n'est pas
 *   invalidé par un nouvel audit, donc aucun lien GitHub ne doit y entrer.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { games, pages, releases } from "@/db/schema";
import type { Lang } from "@/i18n/config";
import { externalGameUrl } from "@/lib/content/game-links";
import { listPublishedGames } from "@/lib/content/games";
import { GAME_FACTS, type GameFacts } from "@/content/game-facts";
import { getPressPublic, isContactToComplete } from "@/lib/content/press";
import { retentionDays } from "../core/quotas";
import { helpEntries } from "./help";
import { isGithubUrl, markdownToPlain, stripGithubUrls } from "./text";

export type KnowledgeKind = "page" | "game" | "release" | "press" | "help";

export interface KnowledgeDoc {
  kind: KnowledgeKind;
  title: string;
  /** Chemin interne (sans préfixe de langue), URL externe publique d'un jeu, ou null. */
  url: string | null;
  updatedAt?: string;
  /** Langue d'une entrée d'aide ; null pour le contenu éditorial (en français, mais toujours proposé). */
  lang: Lang | null;
  /** Texte brut, ou Markdown pour `markdown: true` (découpé par titres). */
  body: string;
  markdown: boolean;
  keywords?: string;
  /** Entrée d'aide : page du site qui la complète (chemin interne), proposée juste après elle si elle répond aussi. */
  see?: string;
}

/** Releases gardées par jeu (comme la page du jeu, qui en montre 10). */
const RELEASES_PER_GAME = 10;

// Libellés bilingues des statuts de jeu. Un statut ajouté par un autre chantier (ex. « sorti ») reste lisible : à défaut de
// libellé, la valeur brute est indexée.
const STATUS_TEXT: Record<string, string> = {
  "en-cours": "En cours (in progress)",
  "en-projet": "En projet (upcoming project)",
  sorti: "Sorti (released)",
};
const statusText = (status: string) => STATUS_TEXT[status] ?? status;

/** URL externe publique d'un jeu : http(s) valide, jamais GitHub. */
export function publicGameUrl(externalUrl: string | null | undefined): string | null {
  const url = externalGameUrl(externalUrl);
  return url && !isGithubUrl(url) ? url : null;
}

/** Infos pratiques d'un jeu : un document par sujet, avec ses propres mots-clés, pour que « installer » ou « antivirus » trouve le bon. */
function factsDocs(name: string, url: string | null, f: GameFacts): KnowledgeDoc[] {
  const sections: GameFacts["sections"] = [
    { title: "Prix, plateformes et compte", text: `${f.price} ${f.platforms} ${f.account}`, keywords: "gratuit payant cout free price mobile smartphone pc navigateur browser inscription account" },
    ...(f.players ? [{ title: "Nombre de joueurs", text: f.players.text, keywords: "multijoueur multiplayer players en ligne online local ecran partage coop solo amis" }] : []),
    ...f.sections,
  ];
  return sections.map((s) => ({ kind: "game", title: name, url, lang: null, body: `## ${s.title}\n\n${s.text}`, markdown: true, keywords: s.keywords }));
}

export async function loadDocuments(db: Db, now = new Date()): Promise<KnowledgeDoc[]> {
  void now;
  const docs: KnowledgeDoc[] = [];

  for (const h of helpEntries({ retentionDays: retentionDays() })) {
    docs.push({ kind: "help", title: h.title, url: h.url, lang: h.lang, body: h.text, markdown: false, keywords: h.keywords, see: h.see });
  }

  const pageRows = await db.select().from(pages).where(eq(pages.published, true));
  for (const p of pageRows) {
    docs.push({ kind: "page", title: p.title, url: `/${p.slug}`, updatedAt: p.updatedAt.toISOString(), lang: null, body: p.body, markdown: true });
  }

  const gameRows = await listPublishedGames(db);
  for (const g of gameRows) {
    const url = publicGameUrl(g.externalUrl);
    const body = g.placeholder
      ? `${g.name}. Projet du studio pas encore dévoilé. Statut : ${statusText(g.status)}.`
      : `${g.name}. Statut : ${statusText(g.status)}. Genre : ${g.genre}.\n\n${g.pitch}\n\n${g.description}`;
    // Pas de date : `updated_at` est celle de la carte, pas celle du jeu.
    docs.push({ kind: "game", title: g.name, url, lang: null, body, markdown: true });
    const facts = !g.placeholder && Object.hasOwn(GAME_FACTS, g.slug) ? GAME_FACTS[g.slug] : undefined;
    if (facts) docs.push(...factsDocs(g.name, url, facts));
  }

  const relRows = await db
    .select({
      tag: releases.tag,
      name: releases.name,
      body: releases.bodyMarkdown,
      publishedAt: releases.publishedAt,
      gameName: games.name,
      externalUrl: games.externalUrl,
    })
    .from(releases)
    .innerJoin(games, eq(games.id, releases.gameId))
    .where(and(eq(games.published, true), eq(releases.prerelease, false)))
    .orderBy(desc(releases.publishedAt), desc(releases.tag));
  const perGame = new Map<string, number>();
  for (const r of relRows) {
    const n = perGame.get(r.gameName) ?? 0;
    if (n >= RELEASES_PER_GAME) continue;
    perGame.set(r.gameName, n + 1);
    docs.push({
      kind: "release",
      title: `${r.gameName} ${r.tag}`,
      url: publicGameUrl(r.externalUrl),
      updatedAt: r.publishedAt.toISOString(),
      lang: null,
      body: `Notes de version ${r.gameName} ${r.tag}${r.name && r.name !== r.tag ? ` (${r.name})` : ""}.\n\n${r.body}`,
      markdown: true,
    });
  }

  const press = await getPressPublic(db);
  if (press.studioText.trim()) {
    docs.push({ kind: "press", title: "Espace presse : le studio", url: "/presse", lang: null, body: press.studioText, markdown: true });
  }
  if (!isContactToComplete(press.contact)) {
    docs.push({
      kind: "press",
      title: "Espace presse : contact",
      url: "/presse",
      lang: null,
      body: `Contact presse du studio : ${press.contact}`,
      markdown: true,
      keywords: "contact contacter ecrire mail adresse joindre",
    });
  }
  return docs;
}

// ---------------------------------------------------------------------------------------------------------------------
// Découpage en passages
// ---------------------------------------------------------------------------------------------------------------------

export const MAX_PASSAGE_CHARS = 480;

export interface Chunk {
  heading: string | null;
  text: string;
}

/** Sépare un texte Markdown en sections par titres (`#` à `######`). Le texte avant le premier titre n'a pas de titre. */
function splitSections(markdown: string): Array<{ heading: string | null; body: string }> {
  const out: Array<{ heading: string | null; body: string }> = [];
  let heading: string | null = null;
  let lines: string[] = [];
  const flush = () => {
    if (lines.join("").trim() || heading) out.push({ heading, body: lines.join("\n") });
  };
  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    const m = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (m) {
      flush();
      heading = markdownToPlain(m[1] ?? "") || null;
      lines = [];
    } else lines.push(line);
  }
  flush();
  return out;
}

function splitLong(block: string, max: number): string[] {
  if (block.length <= max) return [block];
  const out: string[] = [];
  let cur = "";
  const push = (piece: string) => {
    if (cur && cur.length + 1 + piece.length > max) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur} ${piece}` : piece;
  };
  for (const sentence of block.split(/(?<=[.!?…])\s+/)) {
    if (sentence.length <= max) push(sentence);
    else for (const word of sentence.split(/\s+/)) push(word);
  }
  if (cur) out.push(cur);
  return out;
}

/** Découpe un document en passages d'au plus MAX_PASSAGE_CHARS caractères : par titres, puis par paragraphes. */
export function chunkDocument(doc: Pick<KnowledgeDoc, "body" | "markdown">): Chunk[] {
  const sections = doc.markdown ? splitSections(doc.body) : [{ heading: null, body: doc.body }];
  const chunks: Chunk[] = [];
  for (const s of sections) {
    const plain = doc.markdown ? markdownToPlain(s.body) : stripGithubUrls(s.body);
    const blocks = plain
      .split(/\n+/)
      .map((b) => b.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .flatMap((b) => splitLong(b, MAX_PASSAGE_CHARS));
    let cur = "";
    for (const b of blocks) {
      if (cur && cur.length + 1 + b.length > MAX_PASSAGE_CHARS) {
        chunks.push({ heading: s.heading, text: cur });
        cur = "";
      }
      cur = cur ? `${cur} ${b}` : b;
    }
    if (cur) chunks.push({ heading: s.heading, text: cur });
    else if (s.heading && blocks.length === 0) chunks.push({ heading: null, text: s.heading });
  }
  return chunks;
}
