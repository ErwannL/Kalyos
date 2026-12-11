import type { Widen } from "./types";

/**
 * Textes de l'interface de chat des agents IA (espace de noms `agent.*`, docs/agents.md section 8).
 * Référence française : `agent-en.ts` est typé `AgentDictionary` et doit avoir exactement les mêmes clés.
 */
export const agentFr = {
  launcher: {
    label: "Assistant",
    ariaLabel: "Ouvrir l'assistant Kalyos",
    closeAriaLabel: "Fermer l'assistant Kalyos",
  },
  panel: {
    title: "Assistant Kalyos",
    close: "Fermer",
    closeAriaLabel: "Fermer l'assistant",
    newConversation: "Nouvelle conversation",
    deleteConversation: "Supprimer la conversation",
    deleteQuestion: "Supprimer définitivement cette conversation ?",
    deleteYes: "Oui, supprimer",
    deleteNo: "Garder",
    deleteFailed: "La conversation n'a pas pu être supprimée. Réessayez dans un instant.",
    historyFailed: "L'historique n'a pas pu être chargé. Vous pouvez quand même poser une question.",
  },
  info: {
    /** Ligne permanente : nature de l'assistant, conservation, suppression. */
    text: (days: number) =>
      `Assistant IA (Claude, d'Anthropic). Vos messages sont conservés ${days} jours ; vous pouvez les supprimer à tout moment.`,
    textUnknown: "Assistant IA (Claude, d'Anthropic). Vos messages sont conservés quelque temps ; vous pouvez les supprimer à tout moment.",
    privacyLink: "Confidentialité",
  },
  suggestions: {
    title: "Pour commencer, vous pouvez demander :",
  },
  messages: {
    logLabel: "Conversation avec l'assistant",
    you: "Vous",
    assistant: "Assistant",
    empty: "Posez votre question : l'assistant répond à partir des informations publiées sur Kalyos.",
    stopped: "Réponse interrompue.",
    noAnswer: "Aucune réponse n'a été reçue.",
  },
  input: {
    label: "Votre question",
    placeholder: "Écrivez votre question ici",
    hint: "Entrée pour envoyer, Maj + Entrée pour aller à la ligne.",
    send: "Envoyer",
    stop: "Arrêter",
    counter: (used: number, max: number) => `${used} / ${max} caractères`,
    tooLong: (max: number) => `Message trop long : ${max} caractères au maximum.`,
  },
  status: {
    loading: "Chargement de la conversation…",
    writing: "L'assistant écrit…",
    searching: "Recherche en cours…",
    tourUnavailable: "La visite guidée n'est pas disponible pour le moment.",
  },
  sources: {
    title: "Sources",
    updatedOn: (date: string) => `mis à jour le ${date}`,
  },
  feedback: {
    groupLabel: "Cette réponse vous a-t-elle aidé ?",
    useful: "Utile",
    notUseful: "Pas utile",
    failed: "Votre avis n'a pas pu être enregistré.",
  },
  card: {
    confirm: "Valider",
    cancel: "Annuler",
    expiresAt: (time: string) => `À valider avant ${time}`,
    working: "Envoi en cours…",
    status: {
      pending: "En attente de votre décision.",
      confirmed: "Action validée.",
      cancelled: "Action annulée.",
      failed: "L'action a échoué.",
      expired: "Cette demande a expiré.",
    },
  },
  errors: {
    invalid: "Votre message n'a pas pu être traité. Vérifiez-le et réessayez.",
    unauthorized: "Votre session ne permet pas d'utiliser l'assistant. Rechargez la page ou reconnectez-vous.",
    rateLimited: (seconds: number | null) =>
      seconds === null
        ? "Vous avez posé beaucoup de questions. Réessayez dans quelques minutes."
        : `Vous avez posé beaucoup de questions. Réessayez dans ${seconds} s.`,
    quotaDaily: "L'assistant a atteint sa limite pour aujourd'hui. Revenez demain, ou écrivez-nous depuis la page de contact.",
    notConfigured: "L'assistant n'est pas disponible pour le moment.",
    modelError: "L'assistant a rencontré un problème. Réessayez dans un instant.",
    network: "La connexion a échoué. Vérifiez votre réseau et réessayez.",
  },
  adminFeedback: {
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
  },
};

export type AgentDictionary = Widen<typeof agentFr>;
