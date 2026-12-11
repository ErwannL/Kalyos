import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentFr } from "@/i18n/agent-fr";
import type { ConversationResponse } from "@/lib/agents/core/protocol";
import AgentChat from "./AgentChat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mockPath = "/";
vi.mock("next/navigation", () => ({ usePathname: () => mockPath }));

const ENDPOINT = "/api/agent/user";
const conversation = (id: string, question: string): ConversationResponse => ({
  conversation: {
    id,
    messages: [
      { id: `${id}-u`, role: "user", content: question, sources: [], feedback: null, createdAt: "2026-12-01T10:00:00Z" },
      { id: `${id}-a`, role: "assistant", content: "Réponse", sources: [], feedback: null, createdAt: "2026-12-01T10:00:01Z" },
    ],
  },
  retentionDays: 30,
});
const EMPTY: ConversationResponse = { conversation: null, retentionDays: 30 };

let root: Root | null = null;
let host: HTMLElement | null = null;
let server: ConversationResponse | "fail" = EMPTY;
let gets = 0;

async function flush() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

async function render(open: boolean) {
  await act(async () => root!.render(<AgentChat endpoint={ENDPOINT} lang="fr" texts={agentFr} open={open} />));
  await flush();
}

async function mountWith(initial: ConversationResponse) {
  server = initial;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await render(true);
  gets = 0; // on ne compte que les relectures, pas le chargement du montage
}

const users = () => Array.from(host!.querySelectorAll(".agent-msg-user .agent-msg-text")).map((e) => e.textContent);
const byText = (text: string) => Array.from(host!.querySelectorAll<HTMLElement>("button")).find((b) => b.textContent?.trim() === text);
const navigate = async (path: string) => {
  mockPath = path;
  await render(true);
};

beforeEach(() => {
  document.body.innerHTML = "";
  mockPath = "/compte";
  gets = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === `${ENDPOINT}/conversation` && (init?.method ?? "GET") === "GET") {
        gets++;
        if (server === "fail") return new Response("{}", { status: 500 });
        return new Response(JSON.stringify(server), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (init?.method === "POST" && String(input) === ENDPOINT) {
        const events = [
          { type: "meta", conversationId: "c1", messageId: "m1" },
          { type: "text", delta: "Vous n'avez aucune sauvegarde" },
          { type: "done", outcome: "answer" },
        ];
        return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), { status: 200, headers: { "Content-Type": "text/event-stream" } });
      }
      return new Response("{}", { status: 404 });
    }),
  );
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
});

describe("AgentChat : relecture de l'historique côté serveur", () => {
  it("changement de chemin après une déconnexion : la conversation de la personne précédente disparaît", async () => {
    await mountWith(conversation("c1", "Quelles sont mes sauvegardes ?"));
    expect(users()).toEqual(["Quelles sont mes sauvegardes ?"]);
    server = EMPTY; // le principal courant n'a plus de conversation
    await navigate("/compte/connexion");
    expect(gets).toBe(1);
    expect(users()).toEqual([]);
    expect(host!.textContent).not.toContain("sauvegardes");
    expect(host!.querySelector('[aria-live="polite"]')!.textContent).toBe("");
    expect(host!.querySelector(".agent-empty")).toBeTruthy();
    expect(byText(agentFr.panel.deleteConversation)).toBeUndefined();
  });

  it("changement de compte : la conversation du nouveau principal remplace l'ancienne", async () => {
    await mountWith(conversation("c1", "Question de A"));
    server = conversation("c2", "Question de B");
    await navigate("/compte/profil");
    expect(users()).toEqual(["Question de B"]);
  });

  it("même conversation côté serveur : l'affichage est conservé", async () => {
    await mountWith(conversation("c1", "Question"));
    await navigate("/studio");
    expect(gets).toBe(1);
    expect(users()).toEqual(["Question"]);
  });

  it("à chaque réouverture du panneau, la conversation est relue", async () => {
    await mountWith(conversation("c1", "Question de A"));
    await render(false);
    expect(gets).toBe(0); // la fermeture seule ne relit rien
    server = EMPTY;
    await render(true);
    expect(gets).toBe(1);
    expect(users()).toEqual([]);
  });

  it("« Nouvelle conversation » : aucun appel au serveur, et la réouverture ou le changement de chemin ne ramènent pas l'ancienne", async () => {
    await mountWith(conversation("c1", "Question"));
    await act(async () => byText(agentFr.panel.newConversation)!.click());
    expect(users()).toEqual([]);
    expect(gets).toBe(0);
    await render(false);
    await render(true);
    await navigate("/studio");
    expect(gets).toBe(0);
    expect(users()).toEqual([]);
  });

  it("panneau vide : aucune relecture", async () => {
    await mountWith(EMPTY);
    await navigate("/studio");
    await render(false);
    await render(true);
    expect(gets).toBe(0);
  });

  it("échec de la relecture : l'affichage reste tel quel", async () => {
    await mountWith(conversation("c1", "Question"));
    server = "fail";
    await navigate("/studio");
    expect(gets).toBe(1);
    expect(users()).toEqual(["Question"]);
  });

  it("une relecture lancée puis un « Nouvelle conversation » : la réponse tardive ne ramène rien", async () => {
    await mountWith(conversation("c1", "Question"));
    server = conversation("c9", "Autre");
    // La relecture part (chemin modifié), le panneau est vidé avant sa réponse.
    mockPath = "/studio";
    await act(async () => {
      root!.render(<AgentChat endpoint={ENDPOINT} lang="fr" texts={agentFr} open />);
      byText(agentFr.panel.newConversation)!.click();
    });
    await flush();
    expect(users()).toEqual([]);
  });

  it("la région d'annonce vocale ne garde pas la dernière réponse de la personne précédente", async () => {
    await mountWith(EMPTY);
    const area = host!.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Mes sauvegardes ?");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => byText(agentFr.input.send)!.click());
    await flush();
    expect(users()).toEqual(["Mes sauvegardes ?"]);
    expect(host!.querySelector('[aria-live="polite"]')!.textContent).toContain("sauvegarde");
    server = EMPTY;
    await navigate("/compte/connexion");
    expect(users()).toEqual([]);
    expect(host!.querySelector('[aria-live="polite"]')!.textContent).toBe("");
  });

  it("la région d'annonce vocale est vidée aussi quand la conversation relue n'est pas vide (changement de compte)", async () => {
    await mountWith(EMPTY);
    const area = host!.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Mes sauvegardes ?");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => byText(agentFr.input.send)!.click());
    await flush();
    expect(host!.querySelector('[aria-live="polite"]')!.textContent).toContain("sauvegarde");
    server = conversation("c-autre", "Question d'une autre personne");
    await navigate("/studio");
    expect(users()).toEqual(["Question d'une autre personne"]);
    expect(host!.querySelector('[aria-live="polite"]')!.textContent).toBe("");
  });
});
