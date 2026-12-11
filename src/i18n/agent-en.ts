import type { AgentDictionary } from "./agent-fr";

/** English texts of the AI agents chat interface. Typed `AgentDictionary`: same keys as `agent-fr.ts`, or typecheck fails. */
export const agentEn: AgentDictionary = {
  launcher: {
    label: "Assistant",
    ariaLabel: "Open the Kalyos assistant",
    closeAriaLabel: "Close the Kalyos assistant",
  },
  panel: {
    title: "Kalyos assistant",
    close: "Close",
    closeAriaLabel: "Close the assistant",
    newConversation: "New conversation",
    deleteConversation: "Delete conversation",
    deleteQuestion: "Permanently delete this conversation?",
    deleteYes: "Yes, delete",
    deleteNo: "Keep it",
    deleteFailed: "The conversation could not be deleted. Please try again in a moment.",
    historyFailed: "The history could not be loaded. You can still ask a question.",
  },
  info: {
    text: (days: number) =>
      `AI assistant (Claude, by Anthropic). Your messages are kept for ${days} days; you can delete them at any time.`,
    textUnknown: "AI assistant (Claude, by Anthropic). Your messages are kept for a limited time; you can delete them at any time.",
    privacyLink: "Privacy",
  },
  suggestions: {
    title: "To get started, you can ask:",
  },
  messages: {
    logLabel: "Conversation with the assistant",
    you: "You",
    assistant: "Assistant",
    empty: "Ask your question: the assistant answers from the information published on Kalyos.",
    stopped: "Answer interrupted.",
    noAnswer: "No answer was received.",
  },
  input: {
    label: "Your question",
    placeholder: "Type your question here",
    hint: "Enter to send, Shift + Enter for a new line.",
    send: "Send",
    stop: "Stop",
    counter: (used: number, max: number) => `${used} / ${max} characters`,
    tooLong: (max: number) => `Message too long: ${max} characters at most.`,
  },
  status: {
    loading: "Loading the conversation…",
    writing: "The assistant is writing…",
    searching: "Searching…",
    tourUnavailable: "The guided tour is not available right now.",
  },
  sources: {
    title: "Sources",
    updatedOn: (date: string) => `updated on ${date}`,
  },
  feedback: {
    groupLabel: "Did this answer help you?",
    useful: "Helpful",
    notUseful: "Not helpful",
    failed: "Your feedback could not be saved.",
  },
  card: {
    confirm: "Confirm",
    cancel: "Cancel",
    expiresAt: (time: string) => `To confirm before ${time}`,
    working: "Sending…",
    status: {
      pending: "Waiting for your decision.",
      confirmed: "Action confirmed.",
      cancelled: "Action cancelled.",
      failed: "The action failed.",
      expired: "This request has expired.",
    },
  },
  errors: {
    invalid: "Your message could not be processed. Please check it and try again.",
    unauthorized: "Your session does not allow using the assistant. Reload the page or sign in again.",
    rateLimited: (seconds: number | null) =>
      seconds === null
        ? "You have asked a lot of questions. Please try again in a few minutes."
        : `You have asked a lot of questions. Please try again in ${seconds} s.`,
    quotaDaily: "The assistant has reached its limit for today. Come back tomorrow, or write to us from the contact page.",
    notConfigured: "The assistant is not available right now.",
    modelError: "The assistant ran into a problem. Please try again in a moment.",
    network: "The connection failed. Check your network and try again.",
  },
  adminFeedback: {
    title: "Assistant: feedback on answers",
    period: "last 30 days",
    useful: "Helpful answers",
    notUseful: "Not helpful answers",
    rate: "Helpful answer rate",
    empty: "No feedback yet.",
    recentTitle: "Latest answers rated not helpful",
    recentNone: "No answer rated not helpful in this period.",
    colQuestion: "Visitor question",
    colAnswer: "Answer",
    colDate: "Answer date",
    topTitle: "Most frequent questions",
    topNone: "No questions in this period.",
    colCount: "Count",
    unavailable: "Assistant feedback is unavailable.",
  },
};
