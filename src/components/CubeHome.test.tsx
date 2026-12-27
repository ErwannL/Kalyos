import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// La scène Three.js est remplacée : le test pilote lui-même la face affichée.
let setCube: (s: { face: number; inside: boolean }) => void;
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeScene({ onState }: { onState: typeof setCube }) {
      setCube = onState;
      return null;
    },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/useRenderMode", () => ({ useRenderState: () => ({ mode: "3d", ready: true, forced: true }) }));

import CubeHome, { type CubeGame } from "./CubeHome";

const game = (slug: string, name: string, githubUrl?: string): CubeGame => ({
  slug,
  name,
  genre: "Test",
  pitch: "Test",
  status: "en-cours",
  accentColor: "#112233",
  href: "https://exemple.fr/",
  githubUrl,
});

let host: HTMLDivElement;
let root: Root;

async function mount(games: CubeGame[]) {
  root = createRoot(host);
  await act(async () =>
    root.render(<CubeHome lang="fr" studioText="" games={games} sections={{ studio: null, games: null, press: null, newsletter: null }} />),
  );
}

/** Liens atteignables : hors de la scène intérieure, la légende reste dans la page mais inerte (la scène la mesure). */
const links = () => [...host.querySelectorAll<HTMLAnchorElement>(".cube-hud .cube-github a")].filter((a) => !a.closest("[inert]"));

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("CubeHome en 3D : liens « Voir sur GitHub »", () => {
  it("affiche, dans la scène intérieure seulement, un lien par jeu autorisé", async () => {
    await mount([game("a", "Jeu A", "https://github.com/x/a"), game("b", "Jeu B"), game("c", "Jeu C", "https://github.com/x/c")]);
    expect(links()).toHaveLength(0);
    await act(async () => setCube({ face: 4, inside: true }));
    expect(links().map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-label")])).toEqual([
      ["Jeu A", "https://github.com/x/a", "Voir le code de Jeu A sur GitHub"],
      ["Jeu C", "https://github.com/x/c", "Voir le code de Jeu C sur GitHub"],
    ]);
    await act(async () => setCube({ face: 2, inside: false }));
    expect(links()).toHaveLength(0);
  });

  it("n'affiche rien si aucun jeu n'a de lien autorisé", async () => {
    await mount([game("b", "Jeu B")]);
    await act(async () => setCube({ face: 4, inside: true }));
    expect(host.querySelector(".cube-caption--inside")).not.toBeNull();
    expect(host.querySelector(".cube-github")).toBeNull();
  });
});
