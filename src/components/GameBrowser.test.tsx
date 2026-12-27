import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Section } from "@/lib/content/game-filter";
import GameBrowser, { type ListedGame } from "./GameBrowser";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const game = (i: number, over: Partial<ListedGame> = {}): ListedGame => ({
  slug: `j${i}`,
  name: `Jeu ${i}`,
  genre: "Test",
  pitch: "Accroche",
  status: "sorti",
  accentColor: "#112233",
  play: [],
  ...over,
});

/** `n` jeux : la moitié dans un dossier, le reste hors dossier. */
const catalog = (n: number, first: Partial<ListedGame> = {}): Section<ListedGame>[] => [
  { id: "voitures", name: "Jeux de voitures", games: Array.from({ length: Math.floor(n / 2) }, (_, i) => game(i, i === 0 ? first : {})), sub: [] },
  { id: "hors_dossier", name: null, games: Array.from({ length: Math.ceil(n / 2) }, (_, i) => game(Math.floor(n / 2) + i)), sub: [] },
];

let host: HTMLDivElement;
let root: Root;

const mount = async (sections: Section<ListedGame>[]) => {
  await act(async () => root.render(<GameBrowser sections={sections} lang="fr" />));
};
const cards = () => host.querySelectorAll("a.game-card");
const status = () => host.querySelector("[role=status]")!.textContent;
const change = async (el: HTMLInputElement | HTMLSelectElement, value: string) => {
  const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLSelectElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLInputElement ? "input" : "change", { bubbles: true }));
  });
};
const search = () => host.querySelector<HTMLInputElement>("input[type=search]")!;
const click = async (name: string) => {
  const button = [...host.querySelectorAll("button")].find((b) => b.textContent === name)!;
  await act(async () => button.click());
};

beforeEach(() => {
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
});

describe("« Tous les jeux »", () => {
  it("sous 10 jeux : sections et cartes vers les fiches, sans recherche", async () => {
    await mount(catalog(7));
    expect(cards()).toHaveLength(7);
    expect(cards()[0]!.getAttribute("href")).toBe("/jeux/j0");
    expect(status()).toBe("7 jeux");
    expect(search()).toBeNull();
    expect(host.querySelector("section#voitures h2")!.textContent).toContain("Jeux de voitures");
    expect(host.textContent).toContain("Hors dossier");
  });

  it("sans aucun dossier : pas de titre « Hors dossier »", async () => {
    await mount([catalog(4)[1]!]);
    expect(host.textContent).not.toContain("Hors dossier");
    expect(host.querySelector("h2")).toBeNull();
  });

  it("un sous-dossier a son sous-titre et son ancre", async () => {
    await mount([{ id: "a", name: "A", games: [game(1)], sub: [{ id: "b", name: "B", games: [game(2)], sub: [] }] }]);
    expect(host.querySelector("section#b h3")!.textContent).toBe("B1 jeu");
    expect(host.querySelector("section#a h2")!.textContent).toBe("A2 jeux");
  });

  it("« Où jouer » ne propose que ce qu'au moins un jeu permet", async () => {
    const options = () => [...host.querySelectorAll("select")][0]!.textContent;
    await mount(catalog(12, { play: ["navigateur"] }));
    expect(options()).toBe("PartoutNavigateur");
  });

  it.each([50, 150])("%i jeux : recherche, filtres, nombre annoncé, état vide et effacement", async (n) => {
    await mount(catalog(n, { name: "Éclair Noir", genre: "Course", status: "en-projet", play: ["telechargement"] }));
    expect(cards()).toHaveLength(n);

    await change(search(), "eclair");
    expect(cards()).toHaveLength(1);
    expect(status()).toBe("1 jeu");

    await change(search(), "introuvable");
    expect(status()).toBe("0 jeu");
    expect(host.textContent).toContain("Aucun jeu ne correspond.");
    await click("Effacer les filtres");
    expect(cards()).toHaveLength(n);
    expect(search().value).toBe("");

    const [where, state] = [...host.querySelectorAll("select")];
    await change(where!, "telechargement");
    expect(cards()).toHaveLength(1);
    await change(where!, "");
    await change(state!, "en-projet");
    expect(cards()).toHaveLength(1);
    await change(state!, "");

    await click(`Hors dossier ${Math.ceil(n / 2)}`);
    expect(status()).toBe(`${Math.ceil(n / 2)} jeux`);
    expect(host.querySelector("section#voitures")).toBeNull();
  });

  it("le serveur rend tous les jeux : la page se lit sans JavaScript", () => {
    const html = renderToStaticMarkup(<GameBrowser sections={catalog(50)} lang="en" />);
    expect(html.match(/href="\/en\/jeux\/j\d+"/g)).toHaveLength(50);
    expect(html).toContain("All games");
  });
});
