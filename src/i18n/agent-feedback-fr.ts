import type { Widen } from "./types";

/** Textes du bloc « avis sur les réponses » du tableau de bord admin : fichier à part pour ne pas embarquer ces libellés dans le JavaScript du site public. */
export const agentFeedbackFr = {
  title: "Assistant : avis sur les réponses",
  period: "30 derniers jours",
  useful: "Réponses utiles",
  notUseful: "Réponses pas utiles",
  rate: "Taux de réponses utiles",
  empty: "Aucun avis pour l'instant.",
  recentTitle: "Dernières réponses jugées pas utiles",
  recentNone: "Aucune réponse jugée pas utile sur la période.",
  colQuestion: "Question du visiteur",
  colAnswer: "Réponse",
  colDate: "Date de la réponse",
  topTitle: "Questions les plus fréquentes",
  topNone: "Aucune question sur la période.",
  colCount: "Nombre",
  unavailable: "Avis de l'assistant indisponibles.",
  ownerOnly: "Le détail des questions et des réponses est réservé au propriétaire.",
  emptyQuestion: "(question vide)",
};

export type AgentFeedbackTexts = Widen<typeof agentFeedbackFr>;
