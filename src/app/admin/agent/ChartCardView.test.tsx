import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChartCard } from "@/lib/agents/admin/tools/stats";
import ChartCardView, { labelStep } from "./ChartCardView";

const card = (values: number[]): ChartCard => ({
  type: "chart",
  title: "Préinscriptions — Ascendrya",
  unit: "préinscriptions",
  period: "7 derniers jours",
  points: values.map((value, i) => ({ label: `12-${String(i + 1).padStart(2, "0")}`, value })),
});
const html = (c: ChartCard) => renderToStaticMarkup(<ChartCardView card={c} lang="fr" />);
const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("ChartCardView", () => {
  it("affiche le titre, le total et le maximum", () => {
    const out = html(card([3, 5, 2]));
    expect(out).toContain("Préinscriptions — Ascendrya");
    expect(out).toContain("<strong>10</strong>");
    expect(out).toContain("<strong>5</strong>");
    expect(out).toContain('role="img"');
    expect(out).toContain("total 10 préinscriptions");
  });

  it("dessine une barre par valeur", () => {
    expect(count(html(card([1, 2, 3, 4])), 'data-testid="chart-bar"')).toBe(4);
  });

  it("donne les valeurs exactes dans un tableau accessible", () => {
    const out = html(card([7, 0, 12]));
    expect(out).toContain('<th scope="row">12-01</th><td>7</td>');
    expect(out).toContain('<th scope="row">12-02</th><td>0</td>');
    expect(out).toContain('<th scope="row">12-03</th><td>12</td>');
  });

  it("espace les étiquettes avec 90 points", () => {
    const values = Array.from({ length: 90 }, (_, i) => i);
    const out = html(card(values));
    expect(count(out, 'data-testid="chart-bar"')).toBe(90);
    const labels = count(out, 'data-testid="chart-label"');
    expect(labels).toBeLessThanOrEqual(8);
    expect(labels).toBeGreaterThan(1);
    expect(count(out, "<tr>")).toBe(91);
  });

  it("garde toutes les étiquettes avec peu de points", () => {
    expect(labelStep(2)).toBe(1);
    expect(count(html(card([1, 2, 3])), 'data-testid="chart-label"')).toBe(3);
  });

  it("ne plante pas quand tout vaut zéro", () => {
    const out = html(card([0, 0, 0]));
    expect(out).toContain("<strong>0</strong>");
    expect(out).not.toContain("NaN");
    expect(out).not.toContain("Infinity");
  });
});
