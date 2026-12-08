import type { ConsistencyIssue } from "./series-memory/consistency";
import type { SeriesMemoryService } from "./series-memory/memory";

export const MAX_BATCH_ENTRIES = 20;
/** Plafond de `max_tokens` par appel. */
export const MAX_OUTPUT_TOKENS = 2048;
const MIN_OUTPUT_TOKENS = 128;

export interface TranslateItem {
  id: string;
  source: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface TranslateRequest {
  sourceLang?: string;
  targetLang: string;
  items: TranslateItem[];
  /** Mémoire de la série : rappel pour le prompt, puis vérification de cohérence des résultats. */
  memory: SeriesMemoryService;
  /** Appelé après chaque appel au modèle (même si sa réponse est ensuite refusée), pour décompter le quota. */
  onUsage?: (usage: Usage) => void | Promise<void>;
}

export interface RejectedItem {
  id: string;
  reason: string;
}

export interface TranslateOutput {
  items: Array<{ id: string; text: string }>;
  /** Éléments non appliqués (placeholders altérés…). */
  rejected: RejectedItem[];
  warnings: ConsistencyIssue[];
  usage: Usage;
}

export interface Translator {
  translate(req: TranslateRequest): Promise<TranslateOutput>;
}

export class TranslationError extends Error {}

/** Approximation grossière et volontairement prudente : 1 token pour 3 caractères. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 3);

/** Sortie attendue d'un lot : la cible fait en moyenne la taille de la source (marge de 1,5 pour le français). */
export function estimateOutputTokens(items: TranslateItem[]): number {
  return Math.ceil(items.reduce((n, i) => n + estimateTokens(i.source) * 1.5 + 12, 0)) + 32;
}

/** `max_tokens` proportionnel au lot, borné par [128, 2048]. */
export function maxTokensFor(items: TranslateItem[]): number {
  return Math.min(MAX_OUTPUT_TOKENS, Math.max(MIN_OUTPUT_TOKENS, estimateOutputTokens(items)));
}

/** Lots de 20 entrées au plus, et dont la sortie attendue tient dans le plafond de `max_tokens`. */
export function planBatches(items: TranslateItem[]): TranslateItem[][] {
  const batches: TranslateItem[][] = [];
  let cur: TranslateItem[] = [];
  for (const item of items) {
    if (cur.length > 0 && (cur.length >= MAX_BATCH_ENTRIES || estimateOutputTokens([...cur, item]) > MAX_OUTPUT_TOKENS)) {
      batches.push(cur);
      cur = [];
    }
    cur.push(item);
  }
  if (cur.length > 0) batches.push(cur);
  return batches;
}
