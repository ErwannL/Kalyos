import { describe, expect, it } from "vitest";
import type { TourStep } from "@/lib/onboarding/types";
import { detectDevice, hrefFor, isExternal, isUsableTarget, nextIndex, placeCard, prevIndex, routeMatches, scrollDelta, visibleSteps } from "./engine";

const mk = (id: string, devices?: TourStep["devices"]): TourStep => ({ id, title: id, body: [], devices });
const steps = [mk("a"), mk("b", ["mobile"]), mk("c", ["desktop"]), mk("d")];

describe("étapes selon l'appareil", () => {
  it("filtre par appareil", () => {
    expect(visibleSteps(steps, "desktop").map((s) => s.id)).toEqual(["a", "c", "d"]);
    expect(visibleSteps(steps, "mobile").map((s) => s.id)).toEqual(["a", "b", "d"]);
  });
  it("nextIndex et prevIndex sautent les étapes masquées", () => {
    expect(nextIndex(steps, 0, "desktop")).toBe(2);
    expect(nextIndex(steps, 0, "mobile")).toBe(1);
    expect(nextIndex(steps, 3, "desktop")).toBe(-1);
    expect(prevIndex(steps, 3, "mobile")).toBe(1);
    expect(prevIndex(steps, 0, "desktop")).toBe(-1);
  });
});

describe("detectDevice", () => {
  const win = (matches: string[]) => ({ matchMedia: (q: string) => ({ matches: matches.includes(q) }) }) as unknown as Window;
  it("mobile si fenêtre étroite ou pointeur tactile", () => {
    expect(detectDevice(win(["(max-width: 40rem)"]))).toBe("mobile");
    expect(detectDevice(win(["(pointer: coarse)"]))).toBe("mobile");
    expect(detectDevice(win([]))).toBe("desktop");
  });
});

describe("routes et liens", () => {
  it("routeMatches ignore le préfixe de langue et la barre finale", () => {
    expect(routeMatches("/en/compte", "/compte")).toBe(true);
    expect(routeMatches("/compte/", "/compte")).toBe(true);
    expect(routeMatches("/en", "/")).toBe(true);
    expect(routeMatches("/jeux", "/compte")).toBe(false);
  });
  it("hrefFor préfixe /en sauf pour l'admin", () => {
    expect(hrefFor("en", "/compte")).toBe("/en/compte");
    expect(hrefFor("fr", "/compte")).toBe("/compte");
    expect(hrefFor("en", "/admin/jeux")).toBe("/admin/jeux");
    expect(hrefFor("en", "/")).toBe("/en");
  });
  it("isExternal", () => {
    expect(isExternal("https://exemple.fr")).toBe(true);
    expect(isExternal("mailto:a@b.fr")).toBe(true);
    expect(isExternal("//cdn.fr")).toBe(true);
    expect(isExternal("/compte")).toBe(false);
  });
});

describe("placeCard", () => {
  const vp = { width: 1000, height: 800 };
  const card = { width: 400, height: 200 };
  it("mobile : feuille en bas", () => {
    expect(placeCard({ top: 10, left: 10, width: 50, height: 50 }, card, { width: 390, height: 800 }, "mobile")).toEqual({ mode: "sheet", top: 600, left: 0 });
  });
  it("sans cible : centrée", () => {
    expect(placeCard(null, card, vp, "desktop")).toEqual({ mode: "center", top: 300, left: 300 });
  });
  it("sous la cible quand la place suffit, centrée horizontalement et bornée", () => {
    const p = placeCard({ top: 100, left: 0, width: 50, height: 40 }, card, vp, "desktop");
    expect(p).toEqual({ mode: "anchored", top: 156, left: 12 });
  });
  it("au-dessus quand il n'y a pas de place dessous", () => {
    const p = placeCard({ top: 600, left: 400, width: 100, height: 100 }, card, vp, "desktop");
    expect(p.mode).toBe("anchored");
    expect(p.top).toBe(600 - 16 - 200);
  });
  it("centrée quand ni dessus ni dessous ne conviennent", () => {
    expect(placeCard({ top: 0, left: 0, width: 1000, height: 800 }, card, vp, "desktop").mode).toBe("center");
  });
  it("reste dans la fenêtre à droite", () => {
    const p = placeCard({ top: 100, left: 960, width: 40, height: 40 }, card, vp, "desktop");
    expect(p.left).toBe(1000 - 400 - 12);
  });
});

describe("isUsableTarget", () => {
  const el = (html: string, w = 10, h = 10) => {
    document.body.innerHTML = html;
    const t = document.getElementById("t")!;
    t.getBoundingClientRect = () => ({ width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0, toJSON: () => ({}) });
    return t;
  };
  it("accepte un élément mesurable", () => expect(isUsableTarget(el('<div id="t"></div>'))).toBe(true));
  it("refuse un contenu masqué visuellement (panneau du cube 3D, motif sr-only)", () => {
    expect(isUsableTarget(el('<div style="clip-path: inset(50%)"><h2 id="t"></h2></div>'))).toBe(false);
  });
  it("refuse null, taille nulle, masqué", () => {
    expect(isUsableTarget(null)).toBe(false);
    expect(isUsableTarget(el('<div id="t"></div>', 0, 10))).toBe(false);
    expect(isUsableTarget(el('<div id="t" style="visibility:hidden"></div>'))).toBe(false);
    expect(isUsableTarget(el('<div id="t" style="display:none"></div>'))).toBe(false);
  });
  it("refuse dans [hidden] ou [aria-hidden=true]", () => {
    expect(isUsableTarget(el('<div hidden><span id="t"></span></div>'))).toBe(false);
    expect(isUsableTarget(el('<div aria-hidden="true"><span id="t"></span></div>'))).toBe(false);
  });
});

describe("scrollDelta", () => {
  it("remonte une petite cible vers le haut pour laisser la place à la carte dessous (ordinateur)", () => {
    expect(scrollDelta({ top: 330, left: 0, width: 600, height: 60 }, 720, "desktop")).toBe(330 - Math.round(720 * 0.22));
  });
  it("sur mobile, place la cible au-dessus de la feuille du bas", () => {
    expect(scrollDelta({ top: 500, left: 0, width: 300, height: 40 }, 844, "mobile")).toBe(Math.round(500 - 844 * 0.12));
  });
  it("centre une grande cible et ne bouge pas pour un écart de moins de 4 px", () => {
    expect(scrollDelta({ top: 100, left: 0, width: 600, height: 400 }, 720, "desktop")).toBe(100 - 160);
    expect(scrollDelta({ top: 160, left: 0, width: 600, height: 50 }, 720, "desktop")).toBe(0);
  });
});
