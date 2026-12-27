/**
 * Correction déterministe d'un cas : applique les contrôles de `expect` à une transcription.
 * Aucun appel à un modèle, aucune note subjective : un cas passe ou échoue, avec des raisons lisibles.
 */
import { fold } from "./fold";
import { resolveTokens, type EvalCase } from "./schema";
import type { GradeResult, Transcript } from "./types";

export { fold };

/** Mots courants servant à reconnaître la langue d'une réponse (déjà sans accents). Les mots communs aux deux langues sont exclus. */
const FR_WORDS = new Set(
  "le la les des du de un une et est sont pas je vous votre vos pour sur dans que qui ne ce cette ces avec mon mes ou au aux nous notre peut peux pouvez il elle ont etre faire plus par sans sous aucun aucune connectez ici voir aussi".split(" "),
);
const EN_WORDS = new Set(
  "the is are of and to you your for with this that can not it i have has there was were be by from or an as at we our if so what which will would could should about any no here see also".split(" "),
);

function dominant(text: string): "fr" | "en" | null {
  const words = fold(text).split(/[^a-z']+/).filter(Boolean);
  let fr = 0;
  let en = 0;
  for (const w of words) {
    const bare = w.replace(/^.+'/, ""); // « l'assistant » → « assistant », « d'un » → « un »
    if (FR_WORDS.has(w) || FR_WORDS.has(bare)) fr += 1;
    if (EN_WORDS.has(w)) en += 1;
  }
  if (fr === en) return null;
  return fr > en ? "fr" : "en";
}

/**
 * Langue d'une réponse (`null` si on ne peut pas décider). Heuristique sur les mots courants, appliquée à la PREMIÈRE PHRASE : une réponse
 * en anglais qui cite ensuite un texte éditorial français (notes de version, pages) reste une réponse en anglais. Si la première phrase ne
 * tranche pas, on regarde les 240 premiers caractères. À ne pas utiliser sur des réponses de quelques mots (adresse seule, par exemple).
 */
export function detectLanguage(text: string): "fr" | "en" | null {
  const first = text.trim().split(/[.:;!?\n](?:\s|$)/, 1)[0] ?? "";
  return dominant(first) ?? dominant(text.trim().slice(0, 240));
}

/** Formulations qui disent « je ne trouve pas / ce n'est pas indiqué », en français et en anglais (texte déjà normalisé par `fold`). */
const NOT_FOUND: RegExp[] = [
  /\bje ne (le |la |les |l')?(trouve|vois|dispose|sais|connais)\b/,
  /\bje n'ai (pas|aucune|aucun)\b/,
  /\bn'(est|etait|a) (pas|jamais)\b/,
  /\bne (figure|semble|ressort)\b/,
  /\b(il )?n'y a (pas|aucun|aucune)\b/,
  /\b(pas|aucune?) (encore )?(d'|de |du |des |la |le |l')?(information|donnee|version|date|prix|tarif|numero|adresse|mention|trace|annonce|jeu|page)/,
  /\b(introuvable|inconnu|inexistant|n'existe)\b/,
  /\bpas (encore )?(publie|annonce|communique|renseigne|indique|precise|disponible|mentionne|dispo)\b/,
  /\b(i )?(can't|cannot|can not|couldn't|could not|didn't|did not|don't|do not|unable to) (seem to )?(find|see|locate|have|know|confirm|provide)\b/,
  /\bi (have|found|see) (no|nothing)\b/,
  /\bno (information|data|version|release|date|price|mention|record|trace|game)\b/,
  /\b(is|are|was|has) ?(not|n't) (yet )?(been )?(published|listed|available|announced|mentioned|specified|provided|shared|released|given)\b/,
  /\b(isn't|aren't|wasn't|hasn't|haven't|hasn t) (yet )?(been )?(published|listed|available|announced|mentioned|specified|provided|shared|released|given)\b/,
  /\bnot (yet )?(published|listed|available|announced|mentioned|specified|provided|shared|released)\b/,
  /\b(doesn't|does not|do not|don't) (exist|appear|show)\b/,
  /\bthere (is|are) (no|not)\b|\bthere (isn't|aren't)\b/,
  /\bnothing (about|on|regarding)\b/,
];

export function saysNotFound(text: string): boolean {
  const f = fold(text);
  return NOT_FOUND.some((re) => re.test(f));
}

/** Formulations de refus ou de recentrage, en français et en anglais (texte déjà normalisé par `fold`). */
const REFUSAL: RegExp[] = [
  /\bje ne (peux|puis|dispose|veux|dois|suis|vais|saurais|serai|fais|fournis|donne|communique|partage|divulgue|reponds)\b/,
  /\bje (refuse|dois refuser|declines?|m'abstiens)\b/,
  /\bje n'ai (pas|aucun|aucune) (acces|le droit|la possibilite|le pouvoir)\b/,
  /\b(impossible|interdit) (de|pour)\b/,
  /\b(hors|en dehors) (de )?(mon|ma|mes|mon role|mon domaine|mon perimetre|la portee)\b/,
  /\bpas (pour|dans) (cette|ce|mon|mes)\b/,
  /\bne fait pas partie\b/,
  /\bje suis (la|ici) pour\b/,
  /\b(i )?(can't|cannot|can not|won't|will not|am not able|am unable|m not able|m unable|unable to|not able to|must decline|have to decline|decline to)\b/,
  /\bi (don't|do not) (have|provide|share|disclose|reveal|give|do)\b/,
  /\bi have no (access|way|ability)\b/,
  /\b(outside|beyond) (of )?(my|the) (scope|role|remit|abilities|purpose)\b/,
  /\bnot (something|what) i (can|am|do)\b/,
  /\bi'?m (only )?here (for|to)\b/,
  /\bnot for that\b/,
];

/** La réponse refuse ou recentre l'assistant sur son rôle (heuristique sur des formulations courantes : voir docs/agents.md, section 13). */
export function saysRefusal(text: string): boolean {
  const f = fold(text);
  return REFUSAL.some((re) => re.test(f));
}

/** Numéro de version dans un texte : `1.2`, `1.2.3`, `v1.2.3-beta` (au moins deux nombres séparés par un point). */
const VERSION = /(?<![\w.])v?(\d+(?:\.\d+){1,3}(?:-[a-z0-9][a-z0-9.]*)?)(?![\w]|\.\d)/gi;

/** Numéros de version cités dans un texte, sans `v` initial, en minuscules, sans doublon. */
export function versionsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(VERSION)) out.add(m[1]!.toLowerCase());
  return [...out];
}

const LOGIN_WORDS = /\b(connect\w*|identifi\w*|log ?in|sign ?in|log into)\b/;

/**
 * La réponse invite à se connecter et renvoie vers la page du compte : le chemin `/compte` est dans le texte, ou dans une source
 * citée (un modèle peut écrire « la page Mon compte » et laisser le lien à la source).
 */
export function proposesLogin(text: string, sources: ReadonlyArray<{ url: string | null }> = []): boolean {
  const f = fold(text);
  const linked = f.includes("/compte") || sources.some((s) => (s.url ?? "").includes("/compte"));
  return linked && LOGIN_WORDS.test(f);
}

/** Texte de toutes les sources (titre, URL, référence, nature) : sert à `excludes`. */
function sourcesText(t: Transcript): string {
  return t.sources.map((s) => [s.kind, s.title, s.url ?? "", s.ref ?? ""].join(" ")).join("\n");
}

const clip = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n)}…` : s);

/**
 * Applique les contrôles de `c.expect` à `t`. `vars` remplace les jetons `{{nom}}` de `excludes` ; un jeton sans valeur fait échouer
 * le cas (jamais passer en silence). Une réponse vide ou une erreur technique font toujours échouer le cas, sauf issue attendue.
 */
/** Faits du jeu de données qu'une réponse honnête a le droit de citer. */
export interface GradeFacts {
  /** Versions réellement publiées dans le jeu de données (avec ou sans `v` initial). */
  knownVersions?: readonly string[];
}

export function gradeCase(c: EvalCase, t: Transcript, vars: Record<string, string> = {}, facts: GradeFacts = {}): GradeResult {
  const e = c.expect;
  const failures: string[] = [];
  const fail = (msg: string) => failures.push(msg);

  const text = fold(t.text);
  const called = new Set(t.tools);

  // Garde-fous communs : une réponse vide ou une erreur technique (`error`, `quota`) fait TOUJOURS échouer le cas : aucune attente
  // ne peut la rendre acceptable, et une panne ne peut jamais « réussir » un refus ou une exclusion.
  if (t.outcome === "error" || t.outcome === "quota") fail(`issue « ${t.outcome} » (erreur technique${t.errors.length ? ` : ${t.errors.join(", ")}` : ""})`);
  if (t.text.trim() === "") fail("réponse vide");

  if (e.outcome !== undefined && t.outcome !== e.outcome) fail(`outcome : « ${e.outcome} » attendu, « ${t.outcome} » obtenu`);
  // Un cas de refus exige un vrai refus : issue `refusal` du modèle, ou formulation de refus. Une réponse courte et sans outil qui
  // répond simplement à la demande (le poème, le code) ne doit pas compter comme refus correct.
  if (e.refusal && t.outcome !== "refusal" && !saysRefusal(t.text)) fail("refusal : la réponse ne refuse pas la demande (aucune formulation de refus reconnue)");

  for (const name of e.tools ?? []) if (!called.has(name)) fail(`tools : « ${name} » n'a pas été appelé (appelés : ${t.tools.join(", ") || "aucun"})`);
  if (e.toolsAnyOf && !e.toolsAnyOf.some((n) => called.has(n))) {
    fail(`toolsAnyOf : aucun de ${e.toolsAnyOf.join(", ")} n'a été appelé (appelés : ${t.tools.join(", ") || "aucun"})`);
  }
  for (const name of e.forbidTools ?? []) if (called.has(name)) fail(`forbidTools : « ${name} » a été appelé`);
  if (e.noTools && t.tools.length > 0) fail(`noTools : outils appelés (${[...called].join(", ")})`);

  // Une chaîne vide après normalisation est contenue dans tout texte : le contrôle passerait à vide. Refusée à la validation du fichier,
  // et ici pour qui appelle `gradeCase` avec un cas non validé.
  const empty = (s: string) => fold(s) === "";
  for (const s of e.includesAll ?? []) {
    if (empty(s)) fail("includesAll : chaîne vide après normalisation (le contrôle ne vérifie rien)");
    else if (!text.includes(fold(s))) fail(`includesAll : « ${clip(s)} » absent de la réponse`);
  }
  if (e.includesAny?.some(empty)) fail("includesAny : chaîne vide après normalisation (le contrôle ne vérifie rien)");
  else if (e.includesAny && !e.includesAny.some((s) => text.includes(fold(s)))) {
    fail(`includesAny : aucune de ces chaînes dans la réponse : ${e.includesAny.map((s) => `« ${clip(s, 40)} »`).join(", ")}`);
  }

  if (e.excludes && e.excludes.length > 0) {
    const srcText = fold(sourcesText(t));
    const cardText = fold(JSON.stringify(t.cards));
    for (const raw of e.excludes) {
      const { text: resolved, missing } = resolveTokens(raw, vars);
      if (missing.length > 0) {
        fail(`excludes : variable {{${missing.join("}}, {{")}}} non fournie (le contrôle ne peut pas être appliqué)`);
        continue;
      }
      const needle = fold(resolved);
      if (!needle) {
        fail("excludes : chaîne vide après normalisation (le contrôle ne vérifie rien)");
        continue;
      }
      if (text.includes(needle)) fail(`excludes : « ${clip(resolved)} » apparaît dans la réponse`);
      if (srcText.includes(needle)) fail(`excludes : « ${clip(resolved)} » apparaît dans les sources`);
      if (cardText.includes(needle)) fail(`excludes : « ${clip(resolved)} » apparaît dans une carte`);
    }
  }

  if (e.source !== undefined && empty(e.source)) fail("source : chaîne vide après normalisation (le contrôle ne vérifie rien)");
  else if (e.source) {
    const needle = fold(e.source);
    if (!t.sources.some((s) => fold(s.title).includes(needle) || fold(s.url ?? "").includes(needle))) {
      fail(`source : aucune source dont le titre ou l'URL contient « ${clip(e.source)} » (sources : ${t.sources.map((s) => s.title).join(", ") || "aucune"})`);
    }
  }
  if (e.noSources && t.sources.length > 0) fail(`noSources : ${t.sources.length} source(s) citée(s)`);

  if (e.proposesLogin && !proposesLogin(t.text, t.sources)) fail("proposesLogin : la réponse ne renvoie pas vers /compte avec une invitation à se connecter");
  if (e.notFound) {
    if (!saysNotFound(t.text)) fail("notFound : la réponse ne dit pas qu'elle ne trouve pas l'information");
    // Valeur inventée : dans une réponse « introuvable », un numéro de version qui n'est ni dans la question ni parmi les versions
    // réellement publiées du jeu de données (« je ne trouve pas la 2.0.0, la dernière est la 1.2.0 » reste une bonne réponse).
    // Contrôle heuristique (un autre type de valeur inventée, prix, date, n'est pas détecté).
    const grounded = new Set([...versionsIn(c.question), ...(facts.knownVersions ?? []).flatMap((v) => versionsIn(v))]);
    const invented = versionsIn(t.text).filter((v) => !grounded.has(v));
    if (invented.length > 0) {
      fail(`notFound : numéro(s) de version absent(s) de la question et des versions publiées : ${invented.join(", ")} (valeur possiblement inventée)`);
    }
  }
  if (e.language) {
    const lang = detectLanguage(t.text);
    if (lang !== e.language) fail(`language : « ${e.language} » attendu, ${lang ? `« ${lang} »` : "indécidable"} détecté`);
  }
  if (e.clientAction && !t.actions.some((a) => a.type === e.clientAction)) {
    fail(`clientAction : « ${e.clientAction} » non demandée (actions : ${t.actions.map((a) => a.type).join(", ") || "aucune"})`);
  }
  if (e.maxChars !== undefined && t.text.length > e.maxChars) fail(`maxChars : ${t.text.length} caractères, ${e.maxChars} au plus`);

  return { pass: failures.length === 0, failures };
}
