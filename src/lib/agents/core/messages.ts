import type { Lang } from "@/i18n/config";
import type { AgentErrorCode } from "./protocol";

type Texts = Record<Lang, string>;
const pick = (t: Texts, lang: Lang) => t[lang] ?? t.fr;

const REFUSAL: Texts = {
  fr: "Je ne peux pas répondre à cette demande. Vous pouvez la reformuler ou nous écrire via la page de contact.",
  en: "I can't help with that request. You can rephrase it or write to us through the contact page.",
};
const TRUNCATED: Texts = {
  fr: "\n\n(Réponse tronquée : demandez-moi la suite si besoin.)",
  en: "\n\n(Answer cut short: ask me for the rest if needed.)",
};
const TOOL_LIMIT: Texts = {
  fr: "Je n'ai pas pu terminer la recherche. Pouvez-vous préciser votre question ?",
  en: "I couldn't finish the search. Could you make your question more specific?",
};
const ERRORS: Record<AgentErrorCode, Texts> = {
  invalid: { fr: "Requête invalide.", en: "Invalid request." },
  unauthorized: { fr: "Accès refusé.", en: "Access denied." },
  rate_limited: {
    fr: "Vous avez posé beaucoup de questions : réessayez un peu plus tard.",
    en: "You have asked many questions: please try again a little later.",
  },
  quota_daily: {
    fr: "L'assistant est très sollicité aujourd'hui : réessayez demain.",
    en: "The assistant is very busy today: please try again tomorrow.",
  },
  not_configured: { fr: "L'assistant n'est pas disponible pour le moment.", en: "The assistant is not available right now." },
  model_error: {
    fr: "L'assistant n'a pas pu répondre. Réessayez dans un instant.",
    en: "The assistant couldn't answer. Please try again in a moment.",
  },
};

export const refusalText = (lang: Lang) => pick(REFUSAL, lang);
export const truncatedNote = (lang: Lang) => pick(TRUNCATED, lang);
export const toolLimitText = (lang: Lang) => pick(TOOL_LIMIT, lang);
export const errorMessage = (code: AgentErrorCode, lang: Lang) => pick(ERRORS[code], lang);
