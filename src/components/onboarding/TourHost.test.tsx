import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HelpOptions, Tour, TourAutostart } from "@/lib/onboarding/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }));
const loadTourAction = vi.fn();
const saveTourProgressAction = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/onboarding/actions", () => ({
  loadTourAction: (...a: unknown[]) => loadTourAction(...a),
  saveTourProgressAction: (...a: unknown[]) => saveTourProgressAction(...(a as [])),
}));

import HelpMenu from "./HelpMenu";
import TourHost from "./TourHost";
import { getSnapshot, resetHelpState } from "./store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const help: HelpOptions = { resumeUser: null, admin: false, resumeAdmin: null };
const tour: Tour = {
  kind: "user",
  title: "Visite",
  steps: [
    { id: "welcome", title: "Bienvenue", body: ["Salut"] },
    { id: "ghost", title: "Fantôme", body: ["x"], target: '[data-tour="absent"]', optional: true },
    { id: "last", title: "Fin", body: ["Au revoir"], items: [{ id: "i", label: "Lien", href: "https://exemple.fr" }] },
  ],
};
const autostart: TourAutostart = { tour, stepIndex: 0 };

let root: Root;
let host: HTMLElement;

async function mount(props: Partial<Parameters<typeof TourHost>[0]> = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<TourHost lang="fr" area="public" persist autostart={autostart} help={help} targetTimeoutMs={300} {...props} />));
}

const dialog = () => document.querySelector<HTMLElement>('[data-testid="tour-dialog"]');
const key = (k: string) => act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
  saveTourProgressAction.mockClear();
  loadTourAction.mockReset();
  push.mockClear();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  resetHelpState();
  vi.unstubAllGlobals();
});

describe("TourHost", () => {
  it("démarre automatiquement sur la première étape", async () => {
    await mount();
    const d = dialog()!;
    expect(d.getAttribute("role")).toBe("dialog");
    expect(d.getAttribute("aria-modal")).toBe("true");
    expect(d.dataset.stepId).toBe("welcome");
    expect(d.querySelector("h2")?.textContent).toBe("Bienvenue");
    expect(d.textContent).toContain("Étape 1 sur 3");
    expect(saveTourProgressAction).toHaveBeenCalledWith(expect.objectContaining({ status: "in-progress", stepIndex: 0, stepCount: 3, stepId: "welcome" }));
  });

  it("ArrowRight saute l'étape optionnelle sans cible et enregistre la suivante", async () => {
    await mount();
    await key("ArrowRight");
    await act(async () => void (await new Promise((r) => setTimeout(r, 500))));
    expect(dialog()!.dataset.stepId).toBe("last");
    expect(dialog()!.textContent).toContain("Étape 3 sur 3");
    expect(saveTourProgressAction).toHaveBeenCalledWith(expect.objectContaining({ status: "in-progress", stepId: "last", stepIndex: 2 }));
    expect(dialog()!.querySelector('a[target="_blank"]')?.getAttribute("rel")).toBe("noopener noreferrer");
    // Terminer
    await act(async () => void [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === "Terminer")!.click());
    expect(saveTourProgressAction).toHaveBeenLastCalledWith(expect.objectContaining({ status: "completed" }));
    expect(dialog()).toBeNull();
  });

  it("Échap met en pause et ferme, le menu Aide propose la reprise", async () => {
    await mount();
    await key("Escape");
    expect(saveTourProgressAction).toHaveBeenLastCalledWith(expect.objectContaining({ status: "paused", stepIndex: 0 }));
    expect(dialog()).toBeNull();
    expect(getSnapshot().help.resumeUser).toEqual({ stepIndex: 0, stepCount: 3 });
  });

  it("Passer la visite enregistre « skipped »", async () => {
    await mount();
    await act(async () => void [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === "Passer la visite")!.click());
    expect(saveTourProgressAction).toHaveBeenLastCalledWith(expect.objectContaining({ status: "skipped" }));
    expect(dialog()).toBeNull();
  });

  it("n'enregistre rien sans persistance", async () => {
    await mount({ persist: false });
    expect(dialog()).not.toBeNull();
    expect(saveTourProgressAction).not.toHaveBeenCalled();
  });

  it("un événement kalyos:tour est pris en charge (defaultPrevented) et charge la visite", async () => {
    loadTourAction.mockResolvedValue({ status: "ok", tour, stepIndex: 2 });
    await mount({ autostart: null });
    expect(dialog()).toBeNull();
    const ev = new CustomEvent("kalyos:tour", { detail: { action: "resume", tour: "user" }, cancelable: true });
    await act(async () => void window.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(true);
    expect(loadTourAction).toHaveBeenCalledWith("user", true);
    expect(dialog()!.dataset.stepId).toBe("last");
  });

  it("étape assistant : surligne le bouton du widget, et une question ouvre l'assistant prérempli (contrat agent user)", async () => {
    // Bouton du widget tel que le livre l'agent utilisateur (src/components/agent/AgentWidget.tsx).
    const widget = document.createElement("button");
    widget.setAttribute("data-tour", "assistant");
    widget.getBoundingClientRect = () => ({ top: 600, left: 1100, width: 56, height: 56, right: 1156, bottom: 656, x: 1100, y: 600, toJSON() {} });
    document.body.appendChild(widget);
    const withAssistant: Tour = {
      kind: "user",
      title: "Visite",
      steps: [
        { id: "assistant", title: "Votre assistant", body: ["Posez-lui vos questions."], target: '[data-tour="assistant"]', optional: true, questions: ["Quand sort Ascendrya ?", "Comment exporter mes données ?"] },
        { id: "finish", title: "Fin", body: ["Au revoir"] },
      ],
    };
    const opened: unknown[] = [];
    const onAssistant = (e: Event) => opened.push((e as CustomEvent).detail);
    window.addEventListener("kalyos:assistant", onAssistant);
    await mount({ autostart: { tour: withAssistant, stepIndex: 0 } });
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(dialog()!.dataset.stepId).toBe("assistant");
    expect(document.querySelector('[data-testid="tour-spotlight"]')).not.toBeNull();
    const question = [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === "Comment exporter mes données ?")!;
    await act(async () => void question.click());
    // La visite se ferme (terminée), puis l'assistant s'ouvre prérempli, une fois le focus rendu.
    expect(dialog()).toBeNull();
    expect(saveTourProgressAction).toHaveBeenLastCalledWith(expect.objectContaining({ status: "completed", stepId: "assistant" }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
    window.removeEventListener("kalyos:assistant", onAssistant);
    expect(opened).toEqual([{ action: "open", question: "Comment exporter mes données ?" }]);
  });

  it("affiche l'erreur quand la visite est indisponible", async () => {
    loadTourAction.mockResolvedValue({ status: "unavailable" });
    await mount({ autostart: null });
    await act(async () => void window.dispatchEvent(new CustomEvent("kalyos:tour", { detail: { action: "start", tour: "admin" }, cancelable: true })));
    expect(dialog()!.textContent).toContain("n'a pas pu être préparée");
  });
});

describe("HelpMenu", () => {
  it("rend le bouton d'aide avec les valeurs par défaut", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<HelpMenu lang="fr" />));
    const b = host.querySelector<HTMLButtonElement>('button[data-tour="help-menu"]')!;
    expect(b.textContent).toBe("Aide");
    expect(b.getAttribute("aria-expanded")).toBe("false");
    await act(async () => b.click());
    expect(b.getAttribute("aria-expanded")).toBe("true");
    const items = [...host.querySelectorAll(".help-menu-item")].map((i) => i.textContent);
    expect(items).toEqual(["Lancer la visite guidée"]);
  });
});
