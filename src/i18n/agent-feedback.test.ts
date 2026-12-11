import { describe, expect, it } from "vitest";
import { agentFeedbackEn } from "./agent-feedback-en";
import { agentFeedbackFr } from "./agent-feedback-fr";

describe("textes du bloc d'avis de l'admin", () => {
  it("mêmes clés en FR et en EN, valeurs non vides et différentes d'une langue à l'autre", () => {
    expect(Object.keys(agentFeedbackEn).sort()).toEqual(Object.keys(agentFeedbackFr).sort());
    for (const [k, fr] of Object.entries(agentFeedbackFr)) {
      const en = (agentFeedbackEn as Record<string, string>)[k]!;
      expect(en.trim(), k).not.toBe("");
      expect(en, `${k} est resté en français`).not.toBe(fr);
    }
  });
});
