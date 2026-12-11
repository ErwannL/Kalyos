/**
 * Questions suggérées par page pour l'agent utilisateur (docs/agents.md section 8). Fichier pur : importable côté client.
 * Chaque page propose exactement 3 questions auxquelles l'agent sait répondre avec ses outils.
 */
import type { Lang } from "@/i18n/config";

export const SUGGESTION_COUNT = 3;

export interface SuggestionContext {
  /** Noms des jeux publiés ; le premier est cité dans la question sur la dernière mise à jour. */
  games?: string[];
}

type PageKind = "home" | "studio" | "press" | "account" | "login" | "register" | "legal" | "subscription" | "other";

const LEGAL_PAGES = ["/mentions-legales", "/confidentialite", "/cgu", "/cgv"];

/** Chemin sans préfixe de langue, sans paramètres ni barre finale. */
function normalizePath(path: string): string {
  let p = path.split(/[?#]/)[0] ?? "";
  if (p === "/en" || p.startsWith("/en/")) p = p.slice(3);
  p = p.replace(/\/+$/, "");
  return p === "" ? "/" : p.startsWith("/") ? p : `/${p}`;
}

function pageKind(path: string): PageKind {
  const p = normalizePath(path);
  if (p === "/") return "home";
  if (p === "/studio") return "studio";
  if (p === "/presse") return "press";
  if (p === "/compte/connexion") return "login";
  if (p === "/compte/inscription") return "register";
  if (p === "/compte" || p.startsWith("/compte/")) return "account";
  if (LEGAL_PAGES.includes(p)) return "legal";
  if (p === "/abonnement" || p.startsWith("/abonnement/")) return "subscription";
  return "other";
}

/** « d'Ascendrya », « de Lumiraw » : élision devant une voyelle ou un h. */
const deName = (name: string): string => (/^[aeiouyhàâéèêîïôû]/i.test(name) ? `d'${name}` : `de ${name}`);

type Builder = (game: string | null) => [string, string, string];

const FR: Record<PageKind, Builder> = {
  home: (g) => [
    g ? `De quand date la dernière mise à jour ${deName(g)} ?` : "De quand date la dernière mise à jour de vos jeux ?",
    "Quels jeux sont en développement ?",
    "Comment ça marche ?",
  ],
  studio: () => ["Qui fait partie du studio ?", "Quels jeux sont en développement ?", "Comment vous contacter ?"],
  press: (g) => [
    "Comment contacter l'équipe pour la presse ?",
    "Quels jeux sont en développement ?",
    g ? `De quand date la dernière mise à jour ${deName(g)} ?` : "De quand date la dernière mise à jour de vos jeux ?",
  ],
  account: () => ["Quelles sont mes préinscriptions ?", "Où sont mes sauvegardes cloud ?", "Comment supprimer mon compte ?"],
  login: () => ["Comment créer un compte Kalyos ?", "Comment ça marche, un compte Kalyos ?", "Comment supprimer mon compte ?"],
  register: () => ["À quoi sert un compte Kalyos ?", "Où sont mes sauvegardes cloud ?", "Comment supprimer mon compte ensuite ?"],
  legal: () => ["Quelles données personnelles conservez-vous ?", "Comment supprimer mon compte ?", "Comment vous contacter ?"],
  subscription: () => ["Comment me désinscrire de la newsletter ?", "Quelles sont mes préinscriptions ?", "Comment vous contacter ?"],
  other: (g) => [
    g ? `De quand date la dernière mise à jour ${deName(g)} ?` : "De quand date la dernière mise à jour de vos jeux ?",
    "Quels jeux sont en développement ?",
    "Comment vous contacter ?",
  ],
};

const EN: Record<PageKind, Builder> = {
  home: (g) => [
    g ? `When was the latest update of ${g}?` : "When was the latest update of your games?",
    "Which games are in development?",
    "How does it work?",
  ],
  studio: () => ["Who is part of the studio?", "Which games are in development?", "How can I contact you?"],
  press: (g) => [
    "How can I contact the team about press?",
    "Which games are in development?",
    g ? `When was the latest update of ${g}?` : "When was the latest update of your games?",
  ],
  account: () => ["What are my pre-registrations?", "Where are my cloud saves?", "How do I delete my account?"],
  login: () => ["How do I create a Kalyos account?", "How does a Kalyos account work?", "How do I delete my account?"],
  register: () => ["What is a Kalyos account for?", "Where are my cloud saves?", "How do I delete my account later?"],
  legal: () => ["What personal data do you keep?", "How do I delete my account?", "How can I contact you?"],
  subscription: () => ["How do I unsubscribe from the newsletter?", "What are my pre-registrations?", "How can I contact you?"],
  other: (g) => [
    g ? `When was the latest update of ${g}?` : "When was the latest update of your games?",
    "Which games are in development?",
    "How can I contact you?",
  ],
};

/** Exactement 3 questions adaptées à la page (`path` sans préfixe de langue). */
export function getSuggestedQuestions(lang: Lang, path: string, context?: SuggestionContext): string[] {
  const game = context?.games?.map((n) => n.trim()).find((n) => n.length > 0) ?? null;
  const table = lang === "en" ? EN : FR;
  return [...table[pageKind(path)](game)];
}
