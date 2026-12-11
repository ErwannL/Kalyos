/**
 * Texte : normalisation pour la recherche (minuscules, sans accents, mots vides, pluriels simples) et conversion
 * Markdown vers texte brut. Fonctions pures.
 */

const STOP_FR = `a ai as au aux avec ce ces cet cette ci comme comment dans de des du elle elles en est et etre eu il ils je j la le les leur
leurs lui ma mais me mes moi mon ne ni nos notre nous on ou par pas pour qu que quel quelle quelles quels qui sa se ses si son sur
ta te tes toi ton tu un une vos votre vous y c d l m n s t qu quoi donc car sont suis sommes etes fait faire peut peux puis puisque
ont avez avons ete cela ca ceci alors aussi bien tout tous toute toutes tres plus moins ou ici la voici voila me nous dois doit
veux veut voudrais souhaite pouvez pouvons puis-je svp merci bonjour salut`;

const STOP_EN = `a an and are as at be been but by can could did do does for from had has have how i if in into is it its me my of on or our
so than that the their them then there these they this to up us was we were what when where which who whom why will with would
you your yours please hello hi can't cannot i'm tell about`;

export const STOP_WORDS: ReadonlySet<string> = new Set(`${STOP_FR} ${STOP_EN}`.split(/\s+/).filter(Boolean));

/** Minuscules, sans accents ni ponctuation : des mots séparés par une espace. */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/['’]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Pluriel simple : « sauvegardes » devient « sauvegarde », « jeux » devient « jeu » (appliqué des deux côtés). */
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && (word.endsWith("s") || word.endsWith("x"))) return word.slice(0, -1);
  return word;
}

/** Mots utiles d'un texte : normalisés, sans mots vides, sans mot d'une seule lettre, avec pluriels simples. */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const w of foldText(text).split(" ")) {
    if (w.length < 2 || STOP_WORDS.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

const GITHUB_URL = /https?:\/\/(?:[\w-]+\.)*(?:github\.com|githubusercontent\.com|github\.io)\b[^\s)\]>"']*/gi;

/** Retire toute URL GitHub d'un texte (elles ne sortent jamais de la base de connaissances ni d'un outil). */
export function stripGithubUrls(text: string): string {
  return text.replace(GITHUB_URL, "").replace(/[ \t]{2,}/g, " ");
}

/** Vrai si l'URL pointe vers GitHub (ou un service qui en dépend). */
export function isGithubUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return /(^|\.)(github\.com|githubusercontent\.com|github\.io)$/.test(host);
  } catch {
    return /github/i.test(url);
  }
}

/**
 * Markdown vers texte brut : titres, gras, listes, liens (le texte seul ; l'adresse d'un `mailto:` est gardée), code, HTML.
 * Les adresses http(s) des liens sont retirées : une source n'est jamais une URL trouvée dans un texte.
 */
export function markdownToPlain(markdown: string, opts: { keepLists?: boolean } = {}): string {
  return stripGithubUrls(markdown)
    .replace(/\r\n?/g, "\n")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\(mailto:([^)\s]+)\)/gi, (_m, text: string, addr: string) => (text.trim() === addr ? addr : `${text} (${addr})`))
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<((?:mailto:)?[^\s<>@]+@[^\s<>]+)>/gi, (_m, addr: string) => addr.replace(/^mailto:/i, ""))
    .replace(/<[^>\n]+>/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, opts.keepLists ? "- " : "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__|\*|_|~~|`)/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Coupe à `max` caractères au dernier espace, avec « … » ; ne coupe pas une paire de substitution. */
export function truncateText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  let cut = max - 1;
  const code = clean.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
  const slice = clean.slice(0, cut);
  const space = slice.lastIndexOf(" ");
  return `${(space > max * 0.6 ? slice.slice(0, space) : slice).replace(/[\s,;:.-]+$/, "")}…`;
}

/**
 * Coupe un texte de plusieurs lignes (notes de version) à `max` caractères sans casser un mot : à la dernière fin de ligne
 * ou au dernier espace, avec « … ». Garde les retours à la ligne ; ne coupe pas une paire de substitution.
 */
export function truncateNotes(text: string, max: number): { text: string; truncated: boolean } {
  const clean = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length <= max) return { text: clean, truncated: false };
  let cut = max - 1;
  const code = clean.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
  const slice = clean.slice(0, cut);
  const boundary = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
  const kept = boundary > max * 0.6 ? slice.slice(0, boundary) : slice;
  return { text: `${kept.replace(/[\s,;:.-]+$/, "")}…`, truncated: true };
}
