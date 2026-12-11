import type { Db } from "@/db/client";
import type { Role } from "@/db/schema";
import { feedbackSummary, topQuestions } from "@/lib/agents/core/journal";

/** Agent observé : l'assistant du site public. */
export const FEEDBACK_AGENT = "user";
export const FEEDBACK_DAYS = 30;
export const QUESTION_MAX = 200;
export const ANSWER_MAX = 300;
const LIST_SIZE = 5;

/** Extraits de conversations de visiteurs : possibles données personnelles, réservés au propriétaire. */
export interface AgentFeedbackExcerpts {
  /** Réponses jugées « pas utiles » : texte brut tronqué, date ISO, aucune identité. */
  recentDown: Array<{ question: string; answer: string; at: string }>;
  topQuestions: Array<{ question: string; count: number }>;
}

export interface AgentFeedbackBlock {
  up: number;
  down: number;
  total: number;
  /** Part de réponses utiles, en pourcentage entier ; `null` tant qu'il n'y a aucun avis. */
  usefulPercent: number | null;
  /** `null` pour un éditeur : les textes ne sont ni lus ni transmis. */
  excerpts: AgentFeedbackExcerpts | null;
}

/** Tronque à `max` caractères (points de code, sans couper un caractère composé de deux unités) avec « … ». */
export function truncateText(text: string, max: number): string {
  const chars = Array.from(text.trim());
  return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

/**
 * Données du bloc « Assistant : avis sur les réponses » : 30 derniers jours, lectures agrégées du journal uniquement.
 * Les compteurs sont pour tout le staff ; les extraits (textes de visiteurs) seulement pour le propriétaire : pour un autre
 * rôle, aucune requête ne lit de texte.
 */
export async function loadAgentFeedback(db: Db, role: Role, now: Date = new Date()): Promise<AgentFeedbackBlock> {
  const from = new Date(now.getTime() - FEEDBACK_DAYS * 86_400_000);
  // `to` est exclusif : on le pousse d'une milliseconde pour compter un avis posé à l'instant même.
  const range = { agent: FEEDBACK_AGENT, from, to: new Date(now.getTime() + 1) };
  const withExcerpts = role === "owner";
  const [fb, top] = await Promise.all([
    feedbackSummary(db, { ...range, excerpts: withExcerpts }),
    withExcerpts ? topQuestions(db, { ...range, limit: LIST_SIZE }) : Promise.resolve([]),
  ]);
  return {
    up: fb.up,
    down: fb.down,
    total: fb.total,
    usefulPercent: fb.total > 0 ? Math.round((fb.up / fb.total) * 100) : null,
    // Reconstruction champ par champ : rien d'autre que ces trois valeurs ne traverse jusqu'à la page.
    excerpts: withExcerpts
      ? {
          recentDown: fb.recentDown.slice(0, LIST_SIZE).map((d) => ({ question: truncateText(d.question, QUESTION_MAX), answer: truncateText(d.answer, ANSWER_MAX), at: d.at })),
          topQuestions: top.slice(0, LIST_SIZE).map((q) => ({ question: truncateText(q.question, QUESTION_MAX), count: q.count })),
        }
      : null,
  };
}
