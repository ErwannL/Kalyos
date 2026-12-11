import { z } from "zod";
import { HISTORY_ACTIONS, HISTORY_RESOURCES, type HistoryFilters } from "@/lib/history";

export type SearchParams = Record<string, string | string[] | undefined>;

/** Valeurs de formulaire conservées (chaînes validées) : sert à préremplir les champs et à construire les liens de pagination. */
export interface HistoryRawParams {
  auteur: string;
  ressource: string;
  q: string;
  action: string;
  du: string;
  au: string;
}

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Date `AAAA-MM-JJ` réelle (le 31 février est refusé), interprétée en UTC ; sinon undefined. */
function parseDay(v: string | undefined): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "");
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : undefined;
}

const schema = z.object({
  auteur: z.string().trim().min(1).max(100).optional().catch(undefined),
  ressource: z.enum(HISTORY_RESOURCES).optional().catch(undefined),
  q: z.string().trim().min(1).max(100).optional().catch(undefined),
  action: z.enum(HISTORY_ACTIONS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});

/** Valide tous les paramètres d'URL : une valeur inconnue ou mal formée est ignorée, jamais d'erreur. */
export function parseHistoryParams(sp: SearchParams): { filters: HistoryFilters; page: number; raw: HistoryRawParams } {
  const p = schema.parse({
    auteur: first(sp.auteur),
    ressource: first(sp.ressource),
    q: first(sp.q),
    action: first(sp.action),
    page: first(sp.page) ?? 1,
  });
  const from = parseDay(first(sp.du));
  const day = parseDay(first(sp.au));
  // `au` est inclusif pour l'utilisateur : la borne `to` (exclue) est le lendemain à 0 h UTC.
  const to = day ? new Date(day.getTime() + 86_400_000) : undefined;
  const filters: HistoryFilters = {};
  if (p.auteur) filters.actorId = p.auteur;
  if (p.ressource) filters.resourceType = p.ressource;
  if (p.q) filters.resourceQuery = p.q;
  if (p.action) filters.action = p.action;
  if (from) filters.from = from;
  if (to) filters.to = to;
  const iso = (d: Date | undefined) => d?.toISOString().slice(0, 10) ?? "";
  return {
    filters,
    page: p.page,
    raw: { auteur: p.auteur ?? "", ressource: p.ressource ?? "", q: p.q ?? "", action: p.action ?? "", du: iso(from), au: iso(day) },
  };
}
