import { describe, expect, it } from "vitest";
import { barLayout, linePoints, linearScale, niceMax, pathFromPoints, ticks } from "./chart-scale";

describe("linearScale", () => {
  it("projette le domaine sur l'étendue, y compris inversée", () => {
    expect(linearScale([0, 10], [0, 100])(5)).toBe(50);
    expect(linearScale([0, 10], [200, 0])(10)).toBe(0);
  });
  it("domaine nul : milieu de l'étendue", () => {
    expect(linearScale([3, 3], [0, 10])(3)).toBe(5);
  });
});

describe("niceMax / ticks", () => {
  it("arrondit au 1-2-5 supérieur", () => {
    expect([0, 1, 3, 7, 12, 23, 51, 100, 101].map(niceMax)).toEqual([1, 1, 5, 10, 20, 50, 100, 100, 200]);
    expect(niceMax(NaN)).toBe(1);
  });
  it("graduations de 0 au maximum arrondi", () => {
    expect(ticks(0)).toEqual([0, 1]);
    const t = ticks(40, 4);
    expect(t[0]).toBe(0);
    expect(t[t.length - 1]).toBe(50);
  });
});

describe("linePoints / pathFromPoints", () => {
  const box = { left: 0, right: 100, top: 0, bottom: 100 };
  it("répartit x uniformément et inverse y", () => {
    expect(linePoints([0, 5, 10], box, 10)).toEqual([
      { x: 0, y: 100 },
      { x: 50, y: 50 },
      { x: 100, y: 0 },
    ]);
  });
  it("une seule valeur ne divise pas par zéro", () => {
    expect(linePoints([4], box, 4)).toEqual([{ x: 0, y: 0 }]);
  });
  it("construit le chemin SVG", () => {
    expect(pathFromPoints([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe("M1 2 L3 4");
    expect(pathFromPoints([])).toBe("");
  });
});

describe("barLayout", () => {
  const box = { left: 0, right: 100, top: 0, bottom: 100 };
  it("bandes égales, hauteur proportionnelle", () => {
    const bars = barLayout([10, 5, 0], box, 10, 0);
    expect(bars.map((b) => b.height)).toEqual([100, 50, 0]);
    expect(bars[1]!.x).toBeCloseTo(33.33, 1);
    expect(bars[0]!.width).toBeCloseTo(33.33, 1);
  });
  it("liste vide", () => {
    expect(barLayout([], box, 1)).toEqual([]);
  });
});
