import ts from "typescript";

/**
 * Détecteur heuristique de texte d'interface en dur (carte 273) : utilisé par `no-hardcoded-text.test.ts`.
 *
 * Règles (analyse syntaxique, pas de regex sur le source brut) :
 * 1. Tout texte JSX (`<p>Bonjour</p>`) contenant une lettre est refusé, quelle que soit la langue : le texte doit venir du dictionnaire.
 * 2. Les attributs porteurs de texte lu par l'utilisateur (`aria-label`, `alt`, `title`, `placeholder`, `label`) en chaîne littérale
 *    contenant une lettre sont refusés.
 * 3. Toute autre chaîne littérale est refusée si elle ressemble à du français : lettre accentuée, ou au moins deux mots courants
 *    (« le », « pour », « votre »…), ou un mot d'interface isolé (« Accueil », « Connexion »…).
 *
 * Limites assumées : une phrase française sans accent ni mot courant (ex. « Jeux ») dans une chaîne hors JSX peut passer ;
 * le test sert de filet, pas de preuve. Les exceptions vont dans `ALLOWED_STRINGS` (avec une justification).
 */

export type Finding = { line: number; text: string; rule: "jsx-text" | "text-attribute" | "french-string" };

/** Liste blanche : chaînes exactes autorisées en dur, et pourquoi. */
export const ALLOWED_STRINGS: Record<string, string> = {
  Kalyos: "Nom de marque, identique dans toutes les langues.",
  "·": "Séparateur typographique.",
  "|": "Séparateur typographique.",
  contenu: "Identifiant d'ancre (#contenu) du lien d'évitement, jamais affiché.",
  "hero-titre": "Identifiant HTML.",
  "studio-titre": "Identifiant HTML.",
  "jeux-titre": "Identifiant HTML.",
  "newsletter-titre": "Identifiant HTML.",
  "presse-accueil": "Identifiant HTML.",
  "en-cours": "Valeur de l'énumération GameStatus (donnée, pas un texte affiché).",
  "en-projet": "Valeur de l'énumération GameStatus (donnée, pas un texte affiché).",
  "Europe/Paris": "Fuseau horaire IANA.",
  "fr-FR": "Locale Intl.",
  "mentions-legales": "Slug d'URL de page éditoriale.",
  jeu: "Nom du paramètre d'URL (?jeu=…) et clé de filtre du journal d'audit, jamais affichés tels quels.",
  Jeu: "Objet de NotFoundError (« Jeu introuvable. »), message de la couche métier traduit par localizeAdminMessage.",
  "Journal : écriture impossible": "Message de journal serveur (console.error), jamais affiché dans l'interface.",
  "[localize] échec de la traduction IA": "Message de journal serveur (console.error), jamais affiché dans l'interface.",
  "ErwannL/idleproject": "Exemple de repo GitHub (placeholder), identique dans toutes les langues.",
  "Config/DefaultEngine.ini": "Chemin de fichier Unreal affiché dans une balise <code>.",
  "[CrashReportClient]": "Nom de section de fichier de configuration Unreal affiché dans une balise <code>.",
  "à-traduire": "Valeur de l'énumération LOC_STATES (clé de comptage), affichée via le dictionnaire.",
};

/** Mots courants du français (hors mots qui sont aussi de l'anglais courant : « a », « on », « as »). */
const FRENCH_WORDS = new Set(
  "le la les un une des du de et pour vos votre vous nous notre nos mon ma mes pas sur avec est cette ce dans qui que ou où ne se sa son ses au aux par plus si ici voir retour aller mot passe adresse compte créer déjà encore tous toutes tout".split(" "),
);
/** Mots d'interface français isolés fréquents (une chaîne qui n'est que l'un d'eux est suspecte). */
const FRENCH_UI_WORDS = new Set(
  "accueil jeux jeu presse connexion inscription confirmer supprimer envoyer envoi suivant précédent fermer ouvrir rechercher enregistrer annuler valider erreur chargement".split(" "),
);
const TEXT_ATTRIBUTES = new Set(["aria-label", "alt", "title", "placeholder", "label"]);
const ACCENTS = /[àâäçéèêëîïôöùûüÿœæ]/i;
const HAS_LETTER = /\p{L}/u;

export function looksFrench(text: string): boolean {
  const t = text.trim();
  if (!t || !HAS_LETTER.test(t)) return false;
  // Chemins, ancres, URL, identifiants : jamais du texte affiché.
  if (/^[/#?]/.test(t) || /^[\w\-./?=&#:%@]+$/.test(t) && /[/.=&#@:]/.test(t)) return false;
  if (ACCENTS.test(t)) return true;
  const words = t.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
  const stop = words.filter((w) => FRENCH_WORDS.has(w.replace(/^[ldjmnst]'/, "")) || FRENCH_WORDS.has(w)).length;
  if (stop >= 2) return true;
  return words.length === 1 && FRENCH_UI_WORDS.has(words[0]!);
}

export function findHardcodedText(source: string, fileName = "file.tsx"): Finding[] {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const out: Finding[] = [];
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const add = (n: ts.Node, text: string, rule: Finding["rule"]) => {
    if (ALLOWED_STRINGS[text.trim()]) return;
    out.push({ line: lineOf(n), text: text.trim().slice(0, 80), rule });
  };

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return; // chemins de modules
    if (ts.isJsxText(node)) {
      const text = node.text.replace(/\s+/g, " ").trim();
      if (text && HAS_LETTER.test(text)) add(node, text, "jsx-text");
    } else if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      const name = node.name.getText(sf);
      const value = node.initializer.text;
      if (TEXT_ATTRIBUTES.has(name) && HAS_LETTER.test(value)) add(node, value, "text-attribute");
      else if (looksFrench(value)) add(node, value, "french-string");
      return;
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!ts.isLiteralTypeNode(node.parent) && looksFrench(node.text)) add(node, node.text, "french-string");
    } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (looksFrench(node.text)) add(node, node.text, "french-string");
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}
