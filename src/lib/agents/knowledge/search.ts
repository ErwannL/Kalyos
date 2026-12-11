/**
 * Index en mémoire de la base de connaissances et recherche de type BM25.
 *
 * - Un index par objet `Db` (WeakMap : les tests utilisent plusieurs bases), gardé tant que l'empreinte du contenu
 *   (une seule petite requête, à chaque recherche) ne change pas, puis reconstruit : aucun redéploiement n'est nécessaire.
 * - L'empreinte combine, par table concernée, le nombre de lignes, la dernière date de modification et des sommes de
 *   longueurs / d'indicateurs : une modification qui ne touche pas `updated_at` (ou une dépublication) est vue aussi.
 *   Limite : une édition directe en base qui garde exactement la même longueur de texte sans changer `updated_at` passe inaperçue.
 */
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { Lang } from "@/i18n/config";
import { localizePath } from "@/i18n/config";
import { chunkDocument, loadDocuments, type KnowledgeDoc, type KnowledgeKind } from "./documents";
import { foldText, tokenize, truncateText } from "./text";

export interface KnowledgePassage {
  title: string;
  /** 500 caractères au plus. */
  excerpt: string;
  /** Chemin interne (préfixé `/en` pour une question en anglais), URL externe publique d'un jeu, ou null. */
  url: string | null;
  kind: KnowledgeKind;
  updatedAt?: string;
  score: number;
}

export interface SearchOptions {
  lang?: Lang;
  limit?: number;
  now?: Date;
}

export const MAX_EXCERPT_CHARS = 500;
export const DEFAULT_LIMIT = 4;
export const MAX_LIMIT = 8;
/** Score minimal d'un passage (somme BM25 sur les mots de la question). Réglé avec knowledge.test.ts : voir « seuil ». */
export const MIN_SCORE = 1.6;
/** Part minimale des mots utiles de la question retrouvés dans le passage. */
export const MIN_COVERAGE = 0.5;
/** Un passage sous cette part du meilleur score est écarté. */
const RELATIVE_FLOOR = 0.35;
const TITLE_WEIGHT = 3;
const K1 = 1.2;
const B = 0.75;
/** Les pages de jeu passent devant leurs notes de version quand la question porte sur le nom du jeu. */
const KIND_FACTOR: Partial<Record<KnowledgeKind, number>> = { game: 1.25 };
const OTHER_LANG_FACTOR = 0.5;
const FUZZY_WEIGHT = 0.6;
const MAX_PER_DOCUMENT = 2;

interface IndexedPassage {
  doc: KnowledgeDoc;
  title: string;
  excerpt: string;
  tf: Map<string, number>;
  titleTerms: Set<string>;
  len: number;
}

export interface KnowledgeIndex {
  passages: IndexedPassage[];
  df: Map<string, number>;
  avgLen: number;
}

const bump = (m: Map<string, number>, term: string, by: number) => m.set(term, (m.get(term) ?? 0) + by);

export function buildIndex(docs: readonly KnowledgeDoc[]): KnowledgeIndex {
  const passages: IndexedPassage[] = [];
  for (const doc of docs) {
    for (const chunk of chunkDocument(doc)) {
      const title = chunk.heading ? `${doc.title} — ${chunk.heading}` : doc.title;
      const tf = new Map<string, number>();
      const titleTerms = new Set<string>();
      let len = 0;
      for (const t of tokenize(chunk.text)) {
        bump(tf, t, 1);
        len += 1;
      }
      for (const t of [...tokenize(title), ...tokenize(doc.keywords ?? "")]) {
        bump(tf, t, TITLE_WEIGHT);
        titleTerms.add(t);
        len += 1;
      }
      passages.push({ doc, title, excerpt: truncateText(chunk.text, MAX_EXCERPT_CHARS), tf, titleTerms, len });
    }
  }
  const df = new Map<string, number>();
  for (const p of passages) for (const t of p.tf.keys()) bump(df, t, 1);
  const avgLen = passages.length ? passages.reduce((n, p) => n + p.len, 0) / passages.length : 1;
  return { passages, df, avgLen };
}

/** Termes de l'index qui prolongent un mot de la question (« supprime » trouve « supprimer »), de 3 lettres au plus. */
function fuzzyTerms(term: string, df: Map<string, number>): string[] {
  if (term.length < 6) return [];
  const out: string[] = [];
  for (const v of df.keys()) {
    if (v === term || v.length < 6 || Math.abs(v.length - term.length) > 3) continue;
    if (v.startsWith(term) || term.startsWith(v)) out.push(v);
  }
  return out;
}

export function searchIndex(index: KnowledgeIndex, question: string, opts: SearchOptions = {}): KnowledgePassage[] {
  const terms = [...new Set(tokenize(question))];
  if (terms.length === 0 || index.passages.length === 0) return [];
  const lang = opts.lang ?? "fr";
  const limit = Math.min(Math.max(opts.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const n = index.passages.length;
  const idf = (t: string) => {
    const d = index.df.get(t) ?? 0;
    return Math.log(1 + (n - d + 0.5) / (d + 0.5));
  };
  const variants = terms.map((t) => ({ term: t, fuzzy: fuzzyTerms(t, index.df) }));
  // Les mots que le site n'emploie nulle part (« capitale », « météo ») ne comptent pas dans la couverture : ils ne
  // peuvent pas être trouvés, et une question naturelle en contient souvent (« combien de temps gardez-vous… »).
  const known = variants.filter((v) => index.df.has(v.term) || v.fuzzy.length > 0).length;
  if (known === 0) return [];

  const scored: Array<{ p: IndexedPassage; score: number }> = [];
  for (const p of index.passages) {
    const norm = 1 - B + (B * p.len) / index.avgLen;
    const bm = (t: string, weight: number) => {
      const f = p.tf.get(t) ?? 0;
      return f === 0 ? 0 : weight * idf(t) * ((f * (K1 + 1)) / (f + K1 * norm));
    };
    let score = 0;
    let matched = 0;
    for (const v of variants) {
      let s = bm(v.term, 1);
      if (s === 0) for (const f of v.fuzzy) s = Math.max(s, bm(f, FUZZY_WEIGHT));
      if (s === 0) continue;
      matched += 1;
      score += s;
      if (p.titleTerms.has(v.term)) score += 0.5 * idf(v.term);
    }
    if (matched === 0 || matched / known < MIN_COVERAGE) continue;
    score *= KIND_FACTOR[p.doc.kind] ?? 1;
    // Les entrées d'aide dans une autre langue que la question passent après celles de la langue demandée.
    if (p.doc.kind === "help" && p.doc.lang !== lang) score *= OTHER_LANG_FACTOR;
    if (score >= MIN_SCORE) scored.push({ p, score });
  }
  scored.sort((a, b) => b.score - a.score || a.p.title.localeCompare(b.p.title));
  const top = scored[0]?.score ?? 0;
  // Une entrée d'aide en tête est suivie de la page du site qui la complète (`see`), si celle-ci répond aussi à la question.
  const first = scored[0]?.p.doc;
  if (first?.kind === "help" && first.see) {
    const at = scored.findIndex((x) => x.p.doc.kind === "page" && x.p.doc.url === first.see);
    if (at > 1) scored.splice(1, 0, ...scored.splice(at, 1));
  }
  const perDoc = new Map<KnowledgeDoc, number>();
  const out: KnowledgePassage[] = [];
  for (const { p, score } of scored) {
    if (first && score < top * RELATIVE_FLOOR && p.doc !== first) {
      if (!(first.see && p.doc.url === first.see)) continue;
    }
    const used = perDoc.get(p.doc) ?? 0;
    if (used >= (p.doc.kind === "help" ? 1 : MAX_PER_DOCUMENT)) continue;
    perDoc.set(p.doc, used + 1);
    const isInternal = p.doc.url?.startsWith("/") ?? false;
    out.push({
      title: p.title,
      excerpt: p.excerpt,
      url: p.doc.url && isInternal ? localizePath(lang, p.doc.url) : p.doc.url,
      kind: p.doc.kind,
      ...(p.doc.updatedAt ? { updatedAt: p.doc.updatedAt } : {}),
      score: Math.round(score * 100) / 100,
    });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cache par base et empreinte
// ---------------------------------------------------------------------------------------------------------------------

/** Une requête : nombre de lignes, dernière modification et sommes de contrôle des tables indexées. */
export async function contentFingerprint(db: Db): Promise<string> {
  const rows = await db.all<Record<string, number | null>>(sql`select
    (select count(*) || ':' || coalesce(max(updated_at), 0) || ':' || coalesce(sum(published), 0) || ':' || coalesce(sum(length(title) + length(body) + length(slug)), 0) from pages) as pages,
    (select count(*) || ':' || coalesce(max(updated_at), 0) || ':' || coalesce(sum(published), 0) || ':' || coalesce(sum(placeholder), 0) || ':' || coalesce(sum(length(name) + length(pitch) + length(description) + length(genre) + length(coalesce(external_url, ''))), 0) || ':' || coalesce(group_concat(status), '') from games) as games,
    (select count(*) || ':' || coalesce(max(published_at), 0) || ':' || coalesce(max(created_at), 0) || ':' || coalesce(sum(prerelease), 0) || ':' || coalesce(sum(length(body_markdown) + length(tag) + length(name)), 0) from releases) as releases,
    (select count(*) || ':' || coalesce(max(updated_at), 0) || ':' || coalesce(sum(length(studio_text) + length(contact)), 0) from press_settings) as press`);
  const r = rows[0] ?? {};
  return [r.pages, r.games, r.releases, r.press].join("|");
}

interface CacheEntry {
  fingerprint: string;
  index: Promise<KnowledgeIndex>;
}
const cache = new WeakMap<Db, CacheEntry>();

/** Index à jour pour cette base : reconstruit seulement si l'empreinte du contenu a changé. */
export async function getIndex(db: Db, now?: Date): Promise<KnowledgeIndex> {
  const fingerprint = await contentFingerprint(db);
  const hit = cache.get(db);
  if (hit && hit.fingerprint === fingerprint) return hit.index;
  const index = loadDocuments(db, now).then(buildIndex);
  const entry: CacheEntry = { fingerprint, index };
  cache.set(db, entry);
  index.catch(() => {
    if (cache.get(db) === entry) cache.delete(db);
  });
  return index;
}

/** Meilleurs passages publics pour une question, ou une liste vide (aucun mot utile ou aucun résultat pertinent). */
export async function searchKnowledge(db: Db, question: string, opts: SearchOptions = {}): Promise<KnowledgePassage[]> {
  if (foldText(question) === "") return [];
  return searchIndex(await getIndex(db, opts.now), question, opts);
}
