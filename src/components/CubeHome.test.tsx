import { act, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LevelItem } from "@/lib/content/tree";
import type { CubePanel } from "./CubeScene";
import type { GameCardData } from "./GameCard";
import type { FaceSpec } from "@/lib/cube/textures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// La scène Three.js est remplacée : le test pilote lui-même la face affichée et les clics sur les panneaux.
type SceneProps = {
  faces: FaceSpec[];
  panels: CubePanel[];
  onState: (s: { face: number; inside: boolean }) => void;
  onOpenGame: (slug: string) => void;
  onOpenFolder: (slug: string) => void;
};
let scene: SceneProps;
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeScene(props: SceneProps) {
      scene = props;
      return null;
    },
}));
const push = vi.fn();
// Comme Next : `useSearchParams` suit les `pushState`.
const listeners = new Set<() => void>();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => {
    const search = useSyncExternalStore(
      (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      () => window.location.search,
    );
    return new URLSearchParams(search);
  },
}));
let mode: "3d" | "lite" = "3d";
vi.mock("@/hooks/useRenderMode", () => ({ useRenderState: () => ({ mode, ready: true, forced: true }) }));

import CubeHome from "./CubeHome";

const game = (slug: string, name: string): LevelItem<GameCardData> => ({
  kind: "game",
  game: { slug, name, genre: "Test", pitch: "Test", status: "en-cours", accentColor: "#112233" },
});
const folder = (slug: string, name: string, items: LevelItem<GameCardData>[]): LevelItem<GameCardData> => ({
  kind: "folder",
  id: slug,
  slug,
  name,
  items,
  count: items.length,
});
const TREE = [game("a", "Jeu A"), folder("voitures", "Jeux de voitures", [game("g", "Ghostline"), game("n", "NORDLYS")])];

let host: HTMLDivElement;
let root: Root;
const nativePush = window.history.pushState.bind(window.history);

async function mount(url = "/") {
  nativePush(null, "", url);
  root = createRoot(host);
  await act(async () => root.render(<CubeHome lang="fr" studioText="" tree={TREE} sections={{ studio: null, press: null, newsletter: null }} />));
}

const inside = () => act(async () => scene.onState({ face: 4, inside: true }));
const hud = () => host.querySelector(".cube-level")!;
const cards = () => [...host.querySelectorAll(".cube-a11y .game-grid a")].map((a) => a.getAttribute("href"));
const click = (el: Element) => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
const escape = (target: EventTarget = window) =>
  act(async () => void target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

beforeEach(() => {
  mode = "3d";
  push.mockClear();
  window.scrollTo = vi.fn();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  vi.spyOn(window.history, "pushState").mockImplementation((data, unused, url) => {
    nativePush(data, unused, url);
    listeners.forEach((l) => l());
  });
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("CubeHome : niveaux de jeux", () => {
  it("accueil : mêmes éléments et même ordre pour les panneaux, la face « Nos jeux » et le HTML", async () => {
    await mount();
    expect(scene.panels.map((p) => [p.kind, p.slug])).toEqual([["game", "a"], ["folder", "voitures"]]);
    expect(scene.faces[2]?.items).toEqual(["Jeu A", "Jeux de voitures (2)"]);
    expect(cards()).toEqual(["/jeux/a", "/?dossier=voitures"]);
    expect(hud().textContent).toBe("Nos jeux3 jeux");
    expect(host.querySelector(".cube-all")?.getAttribute("href")).toBe("/jeux");
    expect(host.querySelector(".cube-all")?.textContent).toBe("Voir les 3 jeux");
    // Présents avant d'entrer dans la scène (elle les mesure), mais inertes.
    expect(hud().hasAttribute("inert")).toBe(true);
    await inside();
    expect(hud().hasAttribute("inert")).toBe(false);
  });

  it("un jeu ouvre sa fiche, un dossier remplace les panneaux et garde les autres paramètres", async () => {
    await mount("/?render=3d");
    await inside();
    await act(async () => scene.onOpenGame("a"));
    expect(push).toHaveBeenCalledWith("/jeux/a");
    await act(async () => scene.onOpenFolder("voitures"));
    expect(window.location.search).toBe("?render=3d&dossier=voitures");
    expect(scene.panels.map((p) => p.slug)).toEqual(["g", "n"]);
    expect(hud().querySelector(".level-title")?.textContent).toBe("Jeux de voitures");
    expect(hud().querySelector(".level-title")?.getAttribute("lang")).toBe("fr");
    expect(hud().querySelector(".level-back")?.getAttribute("href")).toBe("/?render=3d");
  });

  it("« Retour » remonte et donne le focus à l'en-tête", async () => {
    await mount("/?dossier=voitures");
    await inside();
    await click(hud().querySelector(".level-back")!);
    expect(window.location.search).toBe("");
    expect(scene.panels.map((p) => p.slug)).toEqual(["a", "voitures"]);
    expect(document.activeElement).toBe(hud().querySelector(".level-title"));
  });

  it("Échap remonte d'un niveau, sauf depuis un champ ou le panneau de contenu", async () => {
    await mount("/?dossier=voitures");
    await inside();
    const input = host.appendChild(document.createElement("input"));
    await escape(input);
    await escape(host.querySelector(".cube-a11y .level-back")!);
    expect(window.location.search).toBe("?dossier=voitures");
    await escape();
    expect(window.location.search).toBe("");
  });

  it("dossier inconnu : l'accueil", async () => {
    await mount("/?dossier=absent");
    expect(scene.panels.map((p) => p.slug)).toEqual(["a", "voitures"]);
    expect(host.querySelector(".level-back")).toBeNull();
  });

  it("version légère : une carte dossier ouvre sur place et le focus passe à l'en-tête ; avec Ctrl, le lien suit son cours", async () => {
    mode = "lite";
    await mount("/?render=lite");
    const card = host.querySelector<HTMLAnchorElement>(".folder-card")!;
    expect(card.getAttribute("aria-label")).toBe("Ouvrir le dossier Jeux de voitures, 2 jeux");
    await act(async () => {
      card.addEventListener("click", (e) => e.preventDefault(), { once: true });
      card.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
    });
    expect(window.location.search).toBe("?render=lite");
    await click(card);
    expect(window.location.search).toBe("?render=lite&dossier=voitures");
    expect([...host.querySelectorAll(".game-grid a")].map((a) => a.getAttribute("href"))).toEqual(["/jeux/g", "/jeux/n"]);
    expect(document.activeElement).toBe(host.querySelector("h2#jeux-titre"));
    expect(document.activeElement?.textContent).toBe("Jeux de voitures");
  });
});
