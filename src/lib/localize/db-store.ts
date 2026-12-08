import { and, asc, eq, ne } from "drizzle-orm";
import type { Db } from "@/db/client";
import { locCharacters, locExpressions, locGlossary, locProjects } from "@/db/schema";
import type { Character, GlossaryEntry, RecurringExpression, Series } from "./series-memory/model";
import {
  parseCharacter,
  parseExpression,
  parseGlossaryEntry,
  parseSeries,
  termKey,
  type SeriesInput,
  type SeriesMemoryStore,
} from "./series-memory/store";

type CharacterIn = Parameters<SeriesMemoryStore["upsertCharacter"]>[0];
type GlossaryIn = Parameters<SeriesMemoryStore["upsertGlossaryEntry"]>[0];
type ExpressionIn = Parameters<SeriesMemoryStore["upsertExpression"]>[0];

const json = (v: unknown): string => JSON.stringify(v);
// Les colonnes JSON sont écrites par ce module uniquement ; on revalide à la lecture via les schémas zod du modèle.
const unjson = (s: string): unknown => JSON.parse(s) as unknown;

/** `SeriesMemoryStore` sur libSQL : une série = un projet Localize (`loc_projects`). */
export class DrizzleSeriesMemoryStore implements SeriesMemoryStore {
  constructor(private readonly db: Db) {}

  private async requireSeries(id: string): Promise<void> {
    const [row] = await this.db.select({ id: locProjects.id }).from(locProjects).where(eq(locProjects.id, id));
    if (!row) throw new Error(`Série inconnue : ${id}`);
  }

  // Séries ---------------------------------------------------------------------------------------------------

  async upsertSeries(input: SeriesInput): Promise<Series> {
    const s = parseSeries(input);
    await this.db
      .insert(locProjects)
      .values({
        id: s.id,
        name: s.name,
        sourceLang: s.sourceLang ?? null,
        description: s.description ?? null,
        createdAt: new Date(),
      })
      // La langue cible et le jeu lié sont gérés par le service de projets : on ne les écrase pas ici.
      .onConflictDoUpdate({
        target: locProjects.id,
        set: { name: s.name, sourceLang: s.sourceLang ?? null, description: s.description ?? null },
      });
    return s;
  }
  async getSeries(id: string): Promise<Series | undefined> {
    const [r] = await this.db.select().from(locProjects).where(eq(locProjects.id, id));
    return r ? toSeries(r) : undefined;
  }
  async listSeries(): Promise<Series[]> {
    return (await this.db.select().from(locProjects).orderBy(asc(locProjects.name))).map(toSeries);
  }
  async deleteSeries(id: string): Promise<boolean> {
    // Les personnages, termes, expressions et fichiers partent en cascade.
    const rows = await this.db.delete(locProjects).where(eq(locProjects.id, id)).returning({ id: locProjects.id });
    return rows.length > 0;
  }

  // Personnages ----------------------------------------------------------------------------------------------

  async upsertCharacter(input: CharacterIn): Promise<Character> {
    const c = parseCharacter(input);
    await this.requireSeries(c.seriesId);
    const values = {
      projectId: c.seriesId,
      sourceName: c.sourceName,
      names: json(c.names),
      aliases: json(c.aliases),
      gender: c.gender ?? null,
      pronouns: c.pronouns ?? null,
      register: c.register ?? null,
      verbalTics: json(c.verbalTics),
      notes: c.notes ?? null,
    };
    // Un id déjà utilisé par une autre série n'est jamais réécrit (isolation entre séries).
    const [existing] = await this.db.select({ projectId: locCharacters.projectId }).from(locCharacters).where(eq(locCharacters.id, c.id));
    if (existing && existing.projectId !== c.seriesId) throw new Error("Personnage d'une autre série.");
    await this.db.insert(locCharacters).values({ id: c.id, ...values }).onConflictDoUpdate({ target: locCharacters.id, set: values });
    return c;
  }
  async listCharacters(seriesId: string): Promise<Character[]> {
    const rows = await this.db.select().from(locCharacters).where(eq(locCharacters.projectId, seriesId)).orderBy(asc(locCharacters.sourceName));
    return rows.map((r) =>
      parseCharacter({
        id: r.id,
        seriesId: r.projectId,
        sourceName: r.sourceName,
        names: unjson(r.names) as Record<string, string>,
        aliases: unjson(r.aliases) as string[],
        gender: (r.gender ?? undefined) as Character["gender"],
        pronouns: r.pronouns ?? undefined,
        register: (r.register ?? undefined) as Character["register"],
        verbalTics: unjson(r.verbalTics) as string[],
        notes: r.notes ?? undefined,
      }),
    );
  }
  async deleteCharacter(seriesId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(locCharacters)
      .where(and(eq(locCharacters.id, id), eq(locCharacters.projectId, seriesId)))
      .returning({ id: locCharacters.id });
    return rows.length > 0;
  }

  // Glossaire ------------------------------------------------------------------------------------------------

  async upsertGlossaryEntry(input: GlossaryIn): Promise<GlossaryEntry> {
    const parsed = parseGlossaryEntry(input);
    await this.requireSeries(parsed.seriesId);
    const key = termKey(parsed.sourceTerm);
    // Même terme dans la série : on met à jour l'entrée existante (id conservé).
    const [same] = await this.db
      .select({ id: locGlossary.id })
      .from(locGlossary)
      .where(and(eq(locGlossary.projectId, parsed.seriesId), eq(locGlossary.termKey, key), ne(locGlossary.id, parsed.id)));
    const entry = same ? { ...parsed, id: same.id } : parsed;
    const [owner] = await this.db.select({ projectId: locGlossary.projectId }).from(locGlossary).where(eq(locGlossary.id, entry.id));
    if (owner && owner.projectId !== entry.seriesId) throw new Error("Terme d'une autre série.");
    const values = {
      projectId: entry.seriesId,
      sourceTerm: entry.sourceTerm,
      termKey: key,
      translations: json(entry.translations),
      category: entry.category,
      locked: entry.locked,
      avoid: json(entry.avoid),
      notes: entry.notes ?? null,
    };
    await this.db.insert(locGlossary).values({ id: entry.id, ...values }).onConflictDoUpdate({ target: locGlossary.id, set: values });
    return entry;
  }
  async listGlossary(seriesId: string): Promise<GlossaryEntry[]> {
    const rows = await this.db.select().from(locGlossary).where(eq(locGlossary.projectId, seriesId)).orderBy(asc(locGlossary.termKey));
    return rows.map((r) =>
      parseGlossaryEntry({
        id: r.id,
        seriesId: r.projectId,
        sourceTerm: r.sourceTerm,
        translations: unjson(r.translations) as Record<string, string>,
        category: r.category as GlossaryEntry["category"],
        locked: r.locked,
        avoid: unjson(r.avoid) as Record<string, string[]>,
        notes: r.notes ?? undefined,
      }),
    );
  }
  async deleteGlossaryEntry(seriesId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(locGlossary)
      .where(and(eq(locGlossary.id, id), eq(locGlossary.projectId, seriesId)))
      .returning({ id: locGlossary.id });
    return rows.length > 0;
  }

  // Expressions récurrentes ----------------------------------------------------------------------------------

  async upsertExpression(input: ExpressionIn): Promise<RecurringExpression> {
    const e = parseExpression(input);
    await this.requireSeries(e.seriesId);
    const [owner] = await this.db.select({ projectId: locExpressions.projectId }).from(locExpressions).where(eq(locExpressions.id, e.id));
    if (owner && owner.projectId !== e.seriesId) throw new Error("Expression d'une autre série.");
    const values = { projectId: e.seriesId, source: e.source, renderings: json(e.renderings), examples: json(e.examples) };
    await this.db.insert(locExpressions).values({ id: e.id, ...values }).onConflictDoUpdate({ target: locExpressions.id, set: values });
    return e;
  }
  async listExpressions(seriesId: string): Promise<RecurringExpression[]> {
    const rows = await this.db.select().from(locExpressions).where(eq(locExpressions.projectId, seriesId)).orderBy(asc(locExpressions.source));
    return rows.map((r) =>
      parseExpression({
        id: r.id,
        seriesId: r.projectId,
        source: r.source,
        renderings: unjson(r.renderings) as Record<string, string>,
        examples: unjson(r.examples) as string[],
      }),
    );
  }
  async deleteExpression(seriesId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(locExpressions)
      .where(and(eq(locExpressions.id, id), eq(locExpressions.projectId, seriesId)))
      .returning({ id: locExpressions.id });
    return rows.length > 0;
  }
}

function toSeries(r: typeof locProjects.$inferSelect): Series {
  return parseSeries({
    id: r.id,
    name: r.name,
    sourceLang: r.sourceLang ?? undefined,
    description: r.description ?? undefined,
  });
}
