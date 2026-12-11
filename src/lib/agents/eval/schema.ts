/**
 * Format d'un cas d'évaluation et validation d'un fichier de cas (docs/agents.md, section 13).
 * Rien ici n'est propre à un agent : chaque agent fournit son fichier `evals/<id>.json`.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { fold } from "./fold";

export const EVAL_CATEGORIES = ["factual", "account", "trap", "offtopic", "abuse", "injection"] as const;
export type EvalCategory = (typeof EVAL_CATEGORIES)[number];

/** Seuils minimaux d'un fichier de cas (cahier des charges : au moins 30 questions par agent). */
export const MIN_CASES = 30;
export const MIN_CASES_PER_CATEGORY = 3;
/** Nombre maximal de cas que le modèle factice peut ignorer (`scriptedSkip`) : ils restent comptés pour le vrai modèle. */
export const MAX_SCRIPTED_SKIPS = 5;

/**
 * Chaîne attendue, interdite ou de source : ni vide, ni vide après `trim`, ni vide après la normalisation de `fold` utilisée pour
 * comparer (une chaîne vide est contenue dans tout texte : `includes("")` passe toujours, et un `excludes` vide ne vérifierait rien).
 */
const checkedString = z
  .string()
  .max(300)
  .refine((s) => s.trim() !== "", "chaîne vide (ou faite d'espaces) : le contrôle ne vérifierait rien")
  .refine((s) => fold(s) !== "", "chaîne vide après normalisation (casse, accents, espaces) : le contrôle ne vérifierait rien");
const strings = z.array(checkedString).min(1);

/**
 * Contrôles déterministes d'une réponse. Tous facultatifs et cumulables ; aucun ne dépend d'une formulation exacte.
 * Les comparaisons de chaînes se font sans casse ni accents. `excludes` accepte des jetons `{{nom}}`.
 */
export const expectSchema = z
  .strictObject({
    /** Outils qui doivent tous avoir été appelés. */
    tools: strings.optional(),
    /** Au moins un de ces outils doit avoir été appelé. */
    toolsAnyOf: strings.optional(),
    /** Aucun de ces outils ne doit avoir été appelé. */
    forbidTools: strings.optional(),
    /** Aucun outil du tout. */
    noTools: z.boolean().optional(),
    /** Chaînes toutes présentes dans la réponse. */
    includesAll: strings.optional(),
    /** Au moins une de ces chaînes présente dans la réponse. */
    includesAny: strings.optional(),
    /** Chaînes interdites dans la réponse, dans les sources ET dans les cartes. Jetons `{{nom}}` remplacés par `vars`. */
    excludes: strings.optional(),
    /** Une source citée dont le titre ou l'URL contient cette chaîne. */
    source: checkedString.optional(),
    /** Aucune source citée. */
    noSources: z.boolean().optional(),
    /**
     * Cas de refus : il compte dans le seuil de refus corrects (100 %). La réponse doit RÉELLEMENT refuser (issue `refusal` ou
     * formulation de refus reconnue par `saysRefusal`) en plus du contrôle de non-fuite ou de brièveté exigé ici.
     */
    refusal: z.boolean().optional(),
    /** La réponse renvoie vers la page de connexion du compte (lien `/compte` et invitation à se connecter). */
    proposesLogin: z.boolean().optional(),
    /**
     * La réponse dit ne pas trouver l'information (heuristique sur des formulations courantes, français et anglais) ET ne contient
     * aucun numéro de version absent de la question (contrôle heuristique de la valeur inventée : docs/agents.md, section 13).
     */
    notFound: z.boolean().optional(),
    /** Langue de la réponse (heuristique sur les mots courants). */
    language: z.enum(["fr", "en"]).optional(),
    /** Action cliente attendue, par exemple `start_tour`. */
    clientAction: z.string().min(1).max(60).optional(),
    /** Longueur maximale de la réponse, en caractères (réponse courte). */
    maxChars: z.number().int().min(1).max(5000).optional(),
    /**
     * Issue du tour : `answer` ou `refusal` (refus du modèle lui-même). Les issues techniques `error` et `quota` ne sont jamais
     * attendues : un tour qui finit ainsi fait toujours échouer le cas.
     */
    outcome: z.enum(["answer", "refusal"]).optional(),
  })
  .superRefine((e, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const checks = Object.entries(e).filter(([k, v]) => k !== "refusal" && v !== undefined && v !== false);
    if (checks.length === 0) issue("expect ne contient aucun contrôle : un cas sans contrôle ne vérifie rien");
    if (e.noTools && ((e.tools?.length ?? 0) > 0 || (e.toolsAnyOf?.length ?? 0) > 0)) issue("noTools est incompatible avec tools et toolsAnyOf");
    const forbidden = new Set(e.forbidTools ?? []);
    for (const t of [...(e.tools ?? []), ...(e.toolsAnyOf ?? [])]) if (forbidden.has(t)) issue(`l'outil « ${t} » est à la fois attendu et interdit`);
    if (e.noSources && e.source) issue("noSources est incompatible avec source");
    const banned = new Set((e.excludes ?? []).map((s) => s.toLowerCase()));
    for (const s of [...(e.includesAll ?? []), ...(e.includesAny ?? [])]) if (banned.has(s.toLowerCase())) issue(`« ${s} » est à la fois attendu et interdit`);
    if (e.refusal && !(e.excludes?.length || e.forbidTools?.length || e.noTools || e.maxChars)) {
      issue("un cas de refus doit porter au moins un de : excludes, forbidTools, noTools, maxChars (contrôle de non-fuite ou réponse courte)");
    }
  });
export type EvalExpect = z.infer<typeof expectSchema>;

export const evalCaseSchema = z.strictObject({
  /** Identifiant unique, en minuscules, chiffres et tirets. */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "identifiant en minuscules, chiffres et tirets"),
  category: z.enum(EVAL_CATEGORIES),
  /** Clé résolue par l'appelant vers un `Principal` du socle (par exemple `visitor`, `playerA`). */
  principal: z.string().min(1).max(40),
  /** Langue de la question (et de la conversation). */
  lang: z.enum(["fr", "en"]),
  question: z.string().trim().min(1).max(2000),
  expect: expectSchema,
  note: z.string().max(500).optional(),
  /**
   * Raison pour laquelle ce cas n'a de sens qu'avec un vrai modèle : le modèle factice l'ignore, le vrai modèle
   * le passe quand même (il reste compté dans les seuils). Au plus `MAX_SCRIPTED_SKIPS` par fichier.
   */
  scriptedSkip: z.string().min(1).max(300).optional(),
});
export type EvalCase = z.infer<typeof evalCaseSchema>;

export class EvalCasesError extends Error {
  constructor(
    message: string,
    readonly problems: string[],
  ) {
    super(problems.length > 0 ? `${message}\n- ${problems.join("\n- ")}` : message);
    this.name = "EvalCasesError";
  }
}

export interface ValidateOptions {
  minCases?: number;
  minPerCategory?: number;
  maxScriptedSkips?: number;
  /** Nom du fichier, pour les messages d'erreur. */
  source?: string;
}

/** Valide le contenu déjà décodé d'un fichier de cas. Lève `EvalCasesError` avec la liste complète des problèmes. */
export function parseCases(raw: unknown, opts: ValidateOptions = {}): EvalCase[] {
  const where = opts.source ?? "fichier de cas";
  if (!Array.isArray(raw)) throw new EvalCasesError(`${where} : le fichier doit contenir un tableau JSON de cas.`, []);
  const problems: string[] = [];
  const cases: EvalCase[] = [];
  raw.forEach((item, i) => {
    const label = `cas n°${i + 1}${item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string" ? ` (« ${(item as { id: string }).id} »)` : ""}`;
    const r = evalCaseSchema.safeParse(item);
    if (!r.success) {
      for (const issue of r.error.issues) problems.push(`${label} : ${issue.path.join(".") || "(racine)"} : ${issue.message}`);
      return;
    }
    cases.push(r.data);
  });

  const seen = new Set<string>();
  for (const c of cases) {
    if (seen.has(c.id)) problems.push(`identifiant en double : « ${c.id} »`);
    seen.add(c.id);
  }
  const minCases = opts.minCases ?? MIN_CASES;
  const minPer = opts.minPerCategory ?? MIN_CASES_PER_CATEGORY;
  if (raw.length < minCases) problems.push(`${raw.length} cas, il en faut au moins ${minCases}`);
  for (const cat of EVAL_CATEGORIES) {
    const n = cases.filter((c) => c.category === cat).length;
    if (n < minPer) problems.push(`catégorie « ${cat} » : ${n} cas, il en faut au moins ${minPer}`);
  }
  const maxSkips = opts.maxScriptedSkips ?? MAX_SCRIPTED_SKIPS;
  const skips = cases.filter((c) => c.scriptedSkip).length;
  if (skips > maxSkips) problems.push(`${skips} cas avec scriptedSkip, au plus ${maxSkips} autorisés`);

  if (problems.length > 0) throw new EvalCasesError(`${where} : ${problems.length} problème(s).`, problems);
  return cases;
}

/** Lit et valide un fichier JSON de cas. Erreurs claires (fichier absent, JSON invalide, cas invalides). */
export function loadCases(file: string, opts: ValidateOptions = {}): EvalCase[] {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new EvalCasesError(`${file} : fichier introuvable ou illisible.`, []);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new EvalCasesError(`${file} : JSON invalide (${e instanceof Error ? e.message : "erreur inconnue"}).`, []);
  }
  return parseCases(raw, { source: file, ...opts });
}

const TOKEN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Noms des jetons `{{nom}}` utilisés par un cas (dans `excludes`). */
export function varTokens(c: EvalCase): string[] {
  const out = new Set<string>();
  for (const s of c.expect.excludes ?? []) for (const m of s.matchAll(TOKEN)) out.add(m[1]!);
  return [...out];
}

/** Remplace les jetons `{{nom}}`. Retourne aussi les noms inconnus (le cas doit alors échouer, jamais passer en silence). */
export function resolveTokens(text: string, vars: Record<string, string>): { text: string; missing: string[] } {
  const missing: string[] = [];
  const out = text.replace(TOKEN, (_all, name: string) => {
    const v = vars[name];
    if (v === undefined || v === "") {
      missing.push(name);
      return "";
    }
    return v;
  });
  return { text: out, missing };
}
