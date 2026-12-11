import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { agentEn } from "@/i18n/agent-en";
import { agentFr } from "@/i18n/agent-fr";
import type { AgentFeedbackBlock as FeedbackData } from "@/lib/dashboard/agent-feedback";
import { AgentFeedbackView } from "./AgentFeedbackView";

const data = (over: Partial<FeedbackData> = {}): FeedbackData => ({ up: 0, down: 0, total: 0, usefulPercent: null, recentDown: [], topQuestions: [], ...over });
const html = (result: Parameters<typeof AgentFeedbackView>[0]["result"], lang: "fr" | "en" = "fr") =>
  renderToStaticMarkup(<AgentFeedbackView result={result} t={(lang === "fr" ? agentFr : agentEn).adminFeedback} lang={lang} />);

const EVIL_IMG = "<img src=x onerror=alert(1)>";
const EVIL_MD = "[lien](https://evil.example)";

describe("AgentFeedbackView", () => {
  it("état vide : message clair, pas de taux", () => {
    const h = html({ ok: true, data: data() });
    expect(h).toContain(agentFr.adminFeedback.empty.replace("'", "&#x27;"));
    expect(h).not.toContain("agent-feedback-rate");
    expect(h).toContain("<h3");
  });

  it("avec des avis : compteurs, taux, tableaux avec en-têtes", () => {
    const h = html({ ok: true, data: data({ up: 3, down: 1, total: 4, usefulPercent: 75, recentDown: [{ question: "Q", answer: "R", at: "2026-12-10T08:00:00.000Z" }], topQuestions: [{ question: "quand ?", count: 4 }] }) });
    expect(h).toContain("75 %");
    expect(h).toContain('scope="col"');
    expect(h).toContain("2026-12-10");
    expect(h).toContain("quand ?");
    expect(h).not.toContain(agentFr.adminFeedback.empty.replace("'", "&#x27;"));
  });

  it("anglais", () => {
    expect(html({ ok: true, data: data() }, "en")).toContain(agentEn.adminFeedback.empty);
  });

  it("erreur de lecture : alerte locale", () => {
    const h = html({ ok: false, error: "x" });
    expect(h).toContain('role="alert"');
    expect(h).toContain(agentFr.adminFeedback.unavailable.replace("'", "&#x27;"));
  });

  it("HTML et Markdown des visiteurs restent du texte : ni img, ni lien, ni balise", () => {
    const h = html({ ok: true, data: data({ down: 1, total: 1, usefulPercent: 0, recentDown: [{ question: EVIL_IMG, answer: EVIL_MD, at: "2026-12-10T08:00:00.000Z" }], topQuestions: [{ question: EVIL_IMG + EVIL_MD, count: 2 }] }) });
    expect(h).not.toContain("<img");
    expect(h).not.toContain("<a ");
    expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(h).toContain("[lien](https://evil.example)");
    const doc = new DOMParser().parseFromString(h, "text/html");
    expect(doc.querySelector("img")).toBeNull();
    expect(doc.querySelector("a")).toBeNull();
    expect(doc.querySelector("[data-testid=agent-feedback-recent] td")!.textContent).toBe(EVIL_IMG);
  });
});
