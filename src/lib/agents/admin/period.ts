import { z } from "zod";

/**
 * Périodes de l'agent admin, en heure de Paris (le studio est en France : « hier » et « cette semaine » s'entendent à
 * l'heure de Paris, pas en UTC). Une période est toujours un intervalle [from, to) : début inclus, fin exclue.
 */
export const TIME_ZONE = "Europe/Paris";

export const PERIODS = [
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "last_7_days",
  "this_month",
  "last_month",
  "last_30_days",
  "last_90_days",
  "all",
] as const;
export type PeriodName = (typeof PERIODS)[number];

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue au format AAAA-MM-JJ.");

/** Champs de période communs aux outils : une période nommée, ou des dates (jour de fin inclus). */
export const periodInput = {
  period: z
    .enum(PERIODS)
    .optional()
    .describe("Période nommée, à l'heure de Paris. « cette semaine » = this_week (depuis lundi). Ignorée si from/to sont donnés."),
  from: isoDay.optional().describe("Premier jour inclus (AAAA-MM-JJ, heure de Paris)."),
  to: isoDay.optional().describe("Dernier jour inclus (AAAA-MM-JJ, heure de Paris)."),
};

export interface ResolvedPeriod {
  from: Date | null;
  to: Date | null;
  /** Description lisible et non ambiguë, à citer dans la réponse : « du 2026-12-07 au 2026-12-13 (heure de Paris) ». */
  label: string;
}

const DTF = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Date et heure murales à Paris pour un instant. */
function parisParts(d: Date) {
  const p = Object.fromEntries(DTF.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), min: Number(p.minute), s: Number(p.second) };
}

/** Décalage de Paris par rapport à UTC à un instant, en ms (+1 h l'hiver, +2 h l'été). */
function offsetAt(d: Date): number {
  const p = parisParts(d);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(d.getTime() / 1000) * 1000;
}

/** Instant de minuit (heure de Paris) du jour civil y-m-d. Les mois et jours hors bornes sont normalisés (32 janvier = 1er février). */
export function parisMidnight(y: number, m: number, d: number): Date {
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetAt(new Date(guess));
  t = guess - offsetAt(new Date(t));
  return new Date(t);
}

/** Jour civil de Paris contenant l'instant. */
export function parisDay(d: Date): { y: number; m: number; d: number } {
  const p = parisParts(d);
  return { y: p.y, m: p.m, d: p.d };
}

/** « AAAA-MM-JJ » du jour de Paris contenant l'instant. */
export function parisDayKey(d: Date): string {
  const p = parisDay(d);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

const fromKey = (k: string): Date => {
  const [y, m, d] = k.split("-").map(Number) as [number, number, number];
  return parisMidnight(y, m, d);
};

function describe(from: Date | null, to: Date | null): string {
  if (!from && !to) return "depuis le début (aucune borne)";
  const a = from ? parisDayKey(from) : "le début";
  const b = to ? parisDayKey(new Date(to.getTime() - 1)) : "aujourd'hui";
  return a === b ? `le ${a} (heure de Paris)` : `du ${a} au ${b} inclus (heure de Paris)`;
}

/**
 * Résout la période d'un appel d'outil. Par défaut : `fallback` (souvent last_30_days ou all selon l'outil).
 * Des dates invalides (31 février) ou inversées sont refusées par une erreur explicite renvoyée au modèle.
 */
export function resolvePeriod(input: { period?: PeriodName; from?: string; to?: string }, now: Date, fallback: PeriodName = "last_30_days"): ResolvedPeriod {
  if (input.from || input.to) {
    for (const k of [input.from, input.to]) if (k && parisDayKey(fromKey(k)) !== k) throw new RangeError(`Date invalide : ${k}.`);
    const from = input.from ? fromKey(input.from) : null;
    const to = input.to ? (() => {
      const [y, m, d] = input.to!.split("-").map(Number) as [number, number, number];
      return parisMidnight(y, m, d + 1);
    })() : null;
    if (from && to && from >= to) throw new RangeError("La date de début doit précéder la date de fin.");
    return { from, to, label: describe(from, to) };
  }
  const name = input.period ?? fallback;
  const t = parisDay(now);
  const today = parisMidnight(t.y, t.m, t.d);
  const tomorrow = parisMidnight(t.y, t.m, t.d + 1);
  // Lundi = début de semaine. getUTCDay sur la date civile : 0 = dimanche.
  const weekday = (new Date(Date.UTC(t.y, t.m - 1, t.d)).getUTCDay() + 6) % 7;
  let from: Date | null;
  let to: Date | null = tomorrow;
  switch (name) {
    case "today":
      from = today;
      break;
    case "yesterday":
      from = parisMidnight(t.y, t.m, t.d - 1);
      to = today;
      break;
    case "this_week":
      from = parisMidnight(t.y, t.m, t.d - weekday);
      break;
    case "last_week":
      from = parisMidnight(t.y, t.m, t.d - weekday - 7);
      to = parisMidnight(t.y, t.m, t.d - weekday);
      break;
    case "last_7_days":
      from = parisMidnight(t.y, t.m, t.d - 6);
      break;
    case "this_month":
      from = parisMidnight(t.y, t.m, 1);
      break;
    case "last_month":
      from = parisMidnight(t.y, t.m - 1, 1);
      to = parisMidnight(t.y, t.m, 1);
      break;
    case "last_30_days":
      from = parisMidnight(t.y, t.m, t.d - 29);
      break;
    case "last_90_days":
      from = parisMidnight(t.y, t.m, t.d - 89);
      break;
    case "all":
      from = null;
      to = null;
      break;
  }
  return { from, to, label: describe(from, to) };
}

/** Jours de Paris (AAAA-MM-JJ) couverts par une période bornée, du plus ancien au plus récent (au plus `max`). */
export function daysOf(p: { from: Date; to: Date }, max = 366): string[] {
  const out: string[] = [];
  const s = parisDay(p.from);
  for (let i = 0; out.length < max; i++) {
    const d = parisMidnight(s.y, s.m, s.d + i);
    if (d >= p.to) break;
    out.push(parisDayKey(d));
  }
  return out;
}
