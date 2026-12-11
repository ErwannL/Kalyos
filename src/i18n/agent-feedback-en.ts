import type { AgentFeedbackTexts } from "./agent-feedback-fr";

/** English texts of the admin dashboard feedback block (separate file: kept out of the public site bundle). */
export const agentFeedbackEn: AgentFeedbackTexts = {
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
  ownerOnly: "Question and answer details are reserved for the owner.",
  emptyQuestion: "(empty question)",
};
