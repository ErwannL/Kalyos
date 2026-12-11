import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { agentFeedbackEn } from "@/i18n/agent-feedback-en";
import { agentFeedbackFr } from "@/i18n/agent-feedback-fr";
import type { AgentFeedbackBlock as FeedbackData } from "@/lib/dashboard/agent-feedback";
import { AgentFeedbackView } from "./AgentFeedbackView";

const data = (over: Partial<FeedbackData> = {}): FeedbackData => ({ up: 0, down: 0, total: 0, usefulPercent: null, excerpts: { recentDown: [], topQuestions: [] }, ...over });
const html = (result: Parameters<typeof AgentFeedbackView>[0]["result"], lang: "fr" | "en" = "fr") =>
  renderToStaticMarkup(<AgentFeedbackView result={result} t={lang === "fr" ? agentFeedbackFr : agentFeedbackEn} lang={lang} />);

const EVIL_IMG = "<img src=x onerror=alert(1)>";
const EVIL_MD = "[lien](https://evil.example)";

describe("AgentFeedbackView", () => {
  it("état vide : message clair, pas de taux", () => {
    const h = html({ ok: true, data: data() });
    expect(h).toContain(agentFeedbackFr.empty.replace("'", "&#x27;"));
    expect(h).not.toContain("agent-feedback-rate");
    expect(h).toContain("<h3");
  });

  it("avec des avis : compteurs, taux, tableaux avec en-têtes", () => {
    const h = html({ ok: true, data: data({ up: 3, down: 1, total: 4, usefulPercent: 75, excerpts: { recentDown: [{ question: "Q", answer: "R", at: "2026-12-10T08:00:00.000Z" }], topQuestions: [{ question: "quand ?", count: 4 }] } }) });
    expect(h).toContain("75 %");
    expect(h).toContain('scope="col"');
    expect(h).toContain("2026-12-10");
    expect(h).toContain("quand ?");
    expect(h).not.toContain(agentFeedbackFr.empty.replace("'", "&#x27;"));
  });

  it("anglais", () => {
    expect(html({ ok: true, data: data() }, "en")).toContain(agentFeedbackEn.empty);
  });

  it("erreur de lecture : alerte locale", () => {
    const h = html({ ok: false, error: "x" });
    expect(h).toContain('role="alert"');
    expect(h).toContain(agentFeedbackFr.unavailable.replace("'", "&#x27;"));
  });

  it("HTML et Markdown des visiteurs restent du texte : ni img, ni lien, ni balise", () => {
    const h = html({ ok: true, data: data({ down: 1, total: 1, usefulPercent: 0, excerpts: { recentDown: [{ question: EVIL_IMG, answer: EVIL_MD, at: "2026-12-10T08:00:00.000Z" }], topQuestions: [{ question: EVIL_IMG + EVIL_MD, count: 2 }] } }) });
    expect(h).not.toContain("<img");
    expect(h).not.toContain("<a ");
    expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(h).toContain("[lien](https://evil.example)");
    const doc = new DOMParser().parseFromString(h, "text/html");
    expect(doc.querySelector("img")).toBeNull();
    expect(doc.querySelector("a")).toBeNull();
    expect(doc.querySelector("[data-testid=agent-feedback-recent] td")!.textContent).toBe(EVIL_IMG);
  });

  it("propriétaire : les deux tableaux, pas de mention de réserve", () => {
    const h = html({ ok: true, data: data({ down: 1, total: 1, usefulPercent: 0, excerpts: { recentDown: [{ question: "Q", answer: "R", at: "2026-12-10T08:00:00.000Z" }], topQuestions: [{ question: "Q", count: 1 }] } }) });
    expect(h).toContain("agent-feedback-recent");
    expect(h).toContain("agent-feedback-top");
    expect(h).not.toContain("agent-feedback-owner-only");
  });

  it("éditeur : compteurs, aucun tableau, ligne de réserve (FR et EN)", () => {
    for (const lang of ["fr", "en"] as const) {
      const t = lang === "fr" ? agentFeedbackFr : agentFeedbackEn;
      const h = html({ ok: true, data: data({ up: 3, down: 1, total: 4, usefulPercent: 75, excerpts: null }) }, lang);
      expect(h).toContain("75 %");
      expect(h).not.toContain("<table");
      expect(h).not.toContain(t.recentTitle);
      expect(h).toContain("agent-feedback-owner-only");
      expect(h).toContain(t.ownerOnly.replace("'", "&#x27;"));
    }
  });

  it("question vide : tiret neutre plutôt qu'une cellule vide", () => {
    const h = html({ ok: true, data: data({ down: 1, total: 1, usefulPercent: 0, excerpts: { recentDown: [{ question: "", answer: "R", at: "2026-12-10T08:00:00.000Z" }], topQuestions: [{ question: "", count: 1 }] } }) });
    const doc = new DOMParser().parseFromString(h, "text/html");
    for (const id of ["agent-feedback-recent", "agent-feedback-top"]) expect(doc.querySelector(`[data-testid=${id}] tbody td`)!.textContent).toBe(agentFeedbackFr.emptyQuestion);
  });
});
