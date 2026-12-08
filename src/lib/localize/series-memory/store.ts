// Copie de manga/packages/series-memory (commit 7eab568). Ne pas modifier ici sans reporter dans le module partagé.
import { randomUUID } from 'node:crypto';
import {
  CharacterSchema,
  GlossaryEntrySchema,
  RecurringExpressionSchema,
  SeriesSchema,
  type Character,
  type CharacterInput,
  type GlossaryEntry,
  type GlossaryEntryInput,
  type RecurringExpression,
  type RecurringExpressionInput,
  type Series,
} from './model';

/** Entrée sans `id` : générée si absente. */
type WithOptionalId<T extends { id: string }> = Omit<T, 'id'> & { id?: string };

export type SeriesInput = WithOptionalId<Series>;

/** Stockage de la mémoire de série. Toutes les opérations sont limitées à une série. */
export interface SeriesMemoryStore {
  upsertSeries(input: SeriesInput): Promise<Series>;
  getSeries(id: string): Promise<Series | undefined>;
  listSeries(): Promise<Series[]>;
  /** Supprime la série et toutes ses entrées. */
  deleteSeries(id: string): Promise<boolean>;

  upsertCharacter(input: WithOptionalId<CharacterInput> & { id?: string }): Promise<Character>;
  listCharacters(seriesId: string): Promise<Character[]>;
  deleteCharacter(seriesId: string, id: string): Promise<boolean>;

  /** Un terme source est unique par série (insensible à la casse) : le réinsérer met l'entrée à jour. */
  upsertGlossaryEntry(input: WithOptionalId<GlossaryEntryInput> & { id?: string }): Promise<GlossaryEntry>;
  listGlossary(seriesId: string): Promise<GlossaryEntry[]>;
  deleteGlossaryEntry(seriesId: string, id: string): Promise<boolean>;

  upsertExpression(input: WithOptionalId<RecurringExpressionInput> & { id?: string }): Promise<RecurringExpression>;
  listExpressions(seriesId: string): Promise<RecurringExpression[]>;
  deleteExpression(seriesId: string, id: string): Promise<boolean>;
}

export const termKey = (term: string): string => term.trim().toLowerCase();

/** Valide une entrée et lui attribue un id. */
export function parseSeries(input: SeriesInput): Series {
  return SeriesSchema.parse({ ...input, id: input.id ?? randomUUID() });
}
export function parseCharacter(input: WithOptionalId<CharacterInput>): Character {
  return CharacterSchema.parse({ ...input, id: input.id ?? randomUUID() });
}
export function parseGlossaryEntry(input: WithOptionalId<GlossaryEntryInput>): GlossaryEntry {
  return GlossaryEntrySchema.parse({ ...input, id: input.id ?? randomUUID() });
}
export function parseExpression(input: WithOptionalId<RecurringExpressionInput>): RecurringExpression {
  return RecurringExpressionSchema.parse({ ...input, id: input.id ?? randomUUID() });
}

