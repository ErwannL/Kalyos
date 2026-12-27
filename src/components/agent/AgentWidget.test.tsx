import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentFr } from "@/i18n/agent-fr";
import { ASSISTANT_EVENT } from "@/lib/agents/core/protocol";
import AgentWidget from "./AgentWidget";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mockPath = "/";
vi.mock("next/navigation", () => ({ usePathname: () => mockPath }));

let root: Root | null = null;
let host: HTMLElement | null = null;
let fetchMock: ReturnType<typeof vi.fn>;

async function flush() {
  await act(async () => {
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(props: Partial<React.ComponentProps<typeof AgentWidget>> = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<AgentWidget lang="fr" texts={agentFr} endpoint="/api/agent/user" {...props} />));
}

const launcher = () => host!.querySelector<HTMLButtonElement>("button.agent-launcher")!;
const dialog = () => host!.querySelector<HTMLElement>('[role="dialog"]');
const textarea = () => host!.querySelector<HTMLTextAreaElement>("textarea");

/** Ouvre au clic, puis attend le chargement à la demande du panneau (import dynamique). */
async function openByClick() {
  await act(async () => launcher().click());
  for (let i = 0; i < 100 && !textarea(); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  await flush();
}

beforeEach(() => {
  document.body.innerHTML = "";
  mockPath = "/";
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ conversation: null, retentionDays: 30 }), { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
});

describe("AgentWidget", () => {
  it("fermé par défaut : seul le bouton est dans la page, aucun appel réseau", async () => {
    await mount();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(textarea()).toBeNull();
    expect(launcher().textContent).toContain(agentFr.launcher.label);
    expect(launcher().getAttribute("aria-expanded")).toBe("false");
    expect(launcher().getAttribute("aria-controls")).toBeTruthy();
  });

  it("porte data-tour=assistant ; data-cube-ignore seulement ouvert (fermé, le cube répond même souris ou focus sur le bouton)", async () => {
    await mount();
    expect(launcher().getAttribute("data-tour")).toBe("assistant");
    expect(host!.querySelector("[data-cube-ignore]")).toBeNull();
    await openByClick();
    expect(host!.querySelector("[data-cube-ignore]")!.contains(launcher())).toBe(true);
  });

  it("ouvre au clic : dialogue étiqueté, chat chargé à la demande, focus dans le champ", async () => {
    await mount();
    await openByClick();
    const d = dialog()!;
    expect(d).toBeTruthy();
    expect(d.hidden).toBe(false);
    expect(launcher().getAttribute("aria-expanded")).toBe("true");
    expect(launcher().getAttribute("aria-controls")).toBe(d.id);
    expect(document.getElementById(d.getAttribute("aria-labelledby")!)!.textContent).toBe(agentFr.panel.title);
    expect(d.getAttribute("aria-modal")).toBeNull(); // non modal sur grand écran
    expect(textarea()).toBeTruthy();
    expect(document.activeElement).toBe(textarea());
    expect(fetchMock).toHaveBeenCalledWith("/api/agent/user/conversation", expect.anything());
  });

  it("Échap ferme et rend le focus au bouton ; le bouton Fermer aussi", async () => {
    await mount();
    await openByClick();
    await act(async () => void textarea()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()!.hidden).toBe(true);
    expect(launcher().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(launcher());

    await openByClick();
    expect(dialog()!.hidden).toBe(false);
    expect(document.activeElement).toBe(textarea());
    const close = Array.from(host!.querySelectorAll("button")).find((b) => b.textContent === agentFr.panel.close)!;
    await act(async () => close.click());
    expect(dialog()!.hidden).toBe(true);
    expect(document.activeElement).toBe(launcher());
  });

  it("ASSISTANT_EVENT ouvre et préremplit la question sans l'envoyer", async () => {
    await mount();
    await act(async () => void window.dispatchEvent(new CustomEvent(ASSISTANT_EVENT, { detail: { action: "open", question: "Que puis-je te demander ?" } })));
    await flush();
    expect(dialog()!.hidden).toBe(false);
    expect(textarea()!.value).toBe("Que puis-je te demander ?");
    expect(fetchMock.mock.calls.every(([, init]) => (init as RequestInit | undefined)?.method !== "POST")).toBe(true);
    // Un second événement avec une autre question remplace le texte.
    await act(async () => void window.dispatchEvent(new CustomEvent(ASSISTANT_EVENT, { detail: { action: "open", question: "Autre" } })));
    await flush();
    expect(textarea()!.value).toBe("Autre");
  });

  it("ASSISTANT_EVENT sans question : ouvre seulement", async () => {
    await mount();
    await act(async () => void window.dispatchEvent(new CustomEvent(ASSISTANT_EVENT, { detail: { action: "open" } })));
    await flush();
    expect(dialog()!.hidden).toBe(false);
    expect(textarea()!.value).toBe("");
  });

  it("les suggestions suivent la page et citent le jeu du contexte", async () => {
    await mount({ suggestionContext: { games: ["Ascendrya"] } });
    await openByClick();
    const texts = () => Array.from(host!.querySelectorAll(".agent-suggestion")).map((b) => b.textContent);
    expect(texts()).toHaveLength(3);
    expect(texts()).toContain("De quand date la dernière mise à jour d'Ascendrya ?");
    mockPath = "/compte";
    await act(async () => root!.render(<AgentWidget lang="fr" texts={agentFr} endpoint="/api/agent/user" suggestionContext={{ games: ["Ascendrya"] }} />));
    await flush();
    expect(texts()).toContain("Comment supprimer mon compte ?");
  });

  it("sous 640 px : plein écran, aria-modal et piège de focus", async () => {
    const mql = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal("matchMedia", vi.fn(() => mql));
    await mount();
    await openByClick();
    expect(dialog()!.getAttribute("aria-modal")).toBe("true");
    const items = Array.from(dialog()!.querySelectorAll<HTMLElement>("button:not([disabled]), textarea, a[href], [tabindex='0']"));
    const first = items[0]!;
    const last = items[items.length - 1]!;
    last.focus();
    await act(async () => void last.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })));
    expect(document.activeElement).toBe(first);
    first.focus();
    await act(async () => void first.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true })));
    expect(document.activeElement).toBe(last);
  });

  it("sous 640 px, panneau fermé : Tab depuis le lanceur n'est pas capturé", async () => {
    const mql = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal("matchMedia", vi.fn(() => mql));
    await mount();
    await openByClick();
    await act(async () => void textarea()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()!.hidden).toBe(true);
    launcher().focus();
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    await act(async () => void launcher().dispatchEvent(tab));
    expect(tab.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(launcher());
  });
});
