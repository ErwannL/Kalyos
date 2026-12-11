import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const subscribeAction = vi.fn();
vi.mock("@/app/abonnement/actions", () => ({ subscribeAction: (...args: unknown[]) => subscribeAction(...args) }));

import SubscribeForm, { resetSubscribeDrafts } from "./SubscribeForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root | null = null;

async function mount(game?: string) {
  root = createRoot(host);
  await act(async () => root!.render(<SubscribeForm lang="fr" game={game} gameName={game ? "Projet 5" : undefined} />));
}

async function unmount() {
  await act(async () => root?.unmount());
  root = null;
}

const email = () => host.querySelector<HTMLInputElement>("input[name=email]")!;
const consent = () => host.querySelector<HTMLInputElement>("input[name=consent]")!;

async function type(input: HTMLInputElement, value: string) {
  // Saisie « comme un visiteur » : React lit la valeur via le setter natif puis l'événement input.
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  resetSubscribeDrafts();
  subscribeAction.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(async () => {
  await unmount();
  host.remove();
});

describe("SubscribeForm : la saisie survit au remontage du formulaire (bascule 3D ↔ version légère de l'accueil)", () => {
  it("part d'un champ vide et d'une case NON cochée", async () => {
    await mount();
    expect(email().value).toBe("");
    expect(consent().checked).toBe(false);
  });

  it("garde l'adresse tapée et la case cochée par le visiteur quand l'accueil remonte le formulaire", async () => {
    await mount();
    await type(email(), "visiteur@example.test");
    await act(async () => consent().click());
    expect(consent().checked).toBe(true);

    await unmount(); // ce que fait l'accueil quand il change de version
    await mount();
    expect(email().value).toBe("visiteur@example.test");
    expect(consent().checked).toBe(true);
  });

  it("un brouillon par formulaire : la préinscription d'un jeu ne reprend pas la saisie de la newsletter", async () => {
    await mount();
    await type(email(), "studio@example.test");
    await unmount();
    await mount("projet-5");
    expect(email().value).toBe("");
    expect(consent().checked).toBe(false);
  });

  it("après une inscription acceptée, le remontage montre encore la confirmation et le brouillon est oublié", async () => {
    subscribeAction.mockResolvedValue({ status: "done" });
    await mount();
    await type(email(), "visiteur@example.test");
    await act(async () => consent().click());
    await act(async () => host.querySelector("form")!.requestSubmit());
    expect(subscribeAction).toHaveBeenCalledTimes(1);
    const sentData = subscribeAction.mock.calls[0]?.[1] as FormData;
    expect(sentData.get("email")).toBe("visiteur@example.test");
    expect(sentData.get("consent")).toBe("on");
    expect(host.querySelector("[role=status]")).not.toBeNull();

    await unmount();
    await mount();
    expect(host.querySelector("[role=status]")).not.toBeNull();
    expect(host.querySelector("form")).toBeNull();
  });

  it("après une erreur (trop de demandes), la saisie reste en place pour réessayer", async () => {
    subscribeAction.mockResolvedValue({ status: "error", message: "Trop de demandes." });
    await mount();
    await type(email(), "visiteur@example.test");
    await act(async () => consent().click());
    await act(async () => host.querySelector("form")!.requestSubmit());
    expect(host.querySelector("[role=alert]")?.textContent).toContain("Trop de demandes.");
    expect(email().value).toBe("visiteur@example.test");
  });
});
