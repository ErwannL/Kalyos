import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentMount, { isAdminPath } from "./AgentMount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mockPath = "/";
vi.mock("next/navigation", () => ({ usePathname: () => mockPath }));

let root: Root | null = null;
let host: HTMLElement | null = null;

async function render() {
  await act(async () => root!.render(<AgentMount lang="fr" />));
  // Chargement à la demande de AgentWidget (import dynamique).
  for (let i = 0; i < 100 && !mockPath.startsWith("/admin") && !host!.querySelector(".agent-launcher"); i++) {
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  }
}
const launcher = () => host!.querySelector(".agent-launcher");

beforeEach(() => {
  document.body.innerHTML = "";
  document.body.removeAttribute("data-assistant");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
});

describe("isAdminPath", () => {
  it("reconnaît /admin et ses sous-chemins, pas un chemin voisin", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/jeux")).toBe(true);
    expect(isAdminPath("/administratif")).toBe(false);
    expect(isAdminPath("/")).toBe(false);
    expect(isAdminPath(null)).toBe(false);
  });
});

describe("AgentMount", () => {
  it("chemin public : le widget est rendu et body porte data-assistant=on", async () => {
    mockPath = "/studio";
    await render();
    expect(launcher()).toBeTruthy();
    expect(document.body.getAttribute("data-assistant")).toBe("on");
  });

  it("/admin et /admin/jeux : rien n'est rendu, l'attribut est retiré", async () => {
    document.body.setAttribute("data-assistant", "on");
    for (const path of ["/admin", "/admin/jeux"]) {
      mockPath = path;
      await render();
      expect(launcher()).toBeNull();
      expect(host!.innerHTML).toBe("");
      expect(document.body.hasAttribute("data-assistant")).toBe(false);
    }
  });

  it("navigation côté client d'une page publique vers /admin, puis retour : le widget disparaît puis revient", async () => {
    mockPath = "/";
    await render();
    expect(launcher()).toBeTruthy();
    mockPath = "/admin";
    await render();
    expect(launcher()).toBeNull();
    expect(document.body.hasAttribute("data-assistant")).toBe(false);
    mockPath = "/en/studio";
    await render();
    expect(launcher()).toBeTruthy();
    expect(document.body.getAttribute("data-assistant")).toBe("on");
  });

  it("depuis un chargement direct sous /admin : le widget n'est jamais monté, donc son lot n'est pas demandé", async () => {
    mockPath = "/admin/jeux";
    await render();
    expect(launcher()).toBeNull();
    expect(document.querySelector(".agent-dialog")).toBeNull();
  });
});
