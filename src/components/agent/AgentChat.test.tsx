import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentEn } from "@/i18n/agent-en";
import { agentFr } from "@/i18n/agent-fr";
import { TOUR_EVENT, type AgentEvent, type ConversationResponse } from "@/lib/agents/core/protocol";
import AgentChat, { type AgentChatProps } from "./AgentChat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ usePathname: () => "/en/studio" }));

const ENDPOINT = "/api/agent/user";
const EMPTY_HISTORY: ConversationResponse = { conversation: null, retentionDays: 30 };

type Handler = (req: { url: string; method: string; body: Record<string, unknown> | null; headers: Headers }) => Response | Promise<Response>;
interface Call {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
  headers: Headers;
}

const enc = new TextEncoder();
const sse = (events: AgentEvent[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
const streamResponse = (body: ReadableStream<Uint8Array> | string, status = 200) =>
  new Response(typeof body === "string" ? enc.encode(body) : body, { status, headers: { "Content-Type": "text/event-stream" } });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

let root: Root | null = null;
let host: HTMLElement | null = null;
let calls: Call[] = [];

/** Installe un `fetch` simulé : l'historique répond par défaut, `handler` gère le reste. */
function mockFetch(handler: Handler, history: ConversationResponse = EMPTY_HISTORY) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const call: Call = { url, method, body: init?.body ? JSON.parse(String(init.body)) : null, headers: new Headers(init?.headers) };
      calls.push(call);
      if (method === "GET" && url === `${ENDPOINT}/conversation`) return json(history);
      return handler(call);
    }),
  );
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(props: Partial<AgentChatProps> = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<AgentChat endpoint={ENDPOINT} lang="fr" texts={agentFr} {...props} />));
  await flush();
  return host;
}

const q = <T extends Element = HTMLElement>(sel: string) => host!.querySelector<T>(sel);
const byText = (text: string, sel = "button") => Array.from(host!.querySelectorAll<HTMLElement>(sel)).find((el) => el.textContent?.trim() === text);
const textarea = () => q<HTMLTextAreaElement>("textarea")!;

async function type(value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(textarea(), value);
    textarea().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(el: HTMLElement | undefined) {
  expect(el).toBeTruthy();
  await act(async () => el!.click());
  await flush();
}
async function ask(text: string, send: string = agentFr.input.send) {
  await type(text);
  await click(byText(send));
}

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AgentChat", () => {
  it("charge l'historique au montage et annonce la conservation", async () => {
    mockFetch(() => json({}), {
      conversation: {
        id: "c1",
        messages: [
          { id: "m1", role: "user", content: "Salut", sources: [], feedback: null, createdAt: "2026-12-01T10:00:00Z" },
          { id: "m2", role: "assistant", content: "Bonjour !", sources: [], feedback: 1, createdAt: "2026-12-01T10:00:01Z" },
        ],
      },
      retentionDays: 14,
    });
    await mount();
    expect(calls[0]).toMatchObject({ method: "GET", url: `${ENDPOINT}/conversation` });
    expect(q('[role="log"]')!.textContent).toContain("Bonjour !");
    expect(q(".agent-info")!.textContent).toContain("14 jours");
    expect(q<HTMLAnchorElement>(".agent-info a")!.getAttribute("href")).toBe("/confidentialite");
    expect(byText(agentFr.feedback.useful)!.getAttribute("aria-pressed")).toBe("true");
  });

  it("le lien de confidentialité est localisé en anglais", async () => {
    mockFetch(() => json({}));
    await mount({ lang: "en", texts: agentEn });
    expect(q<HTMLAnchorElement>(".agent-info a")!.getAttribute("href")).toBe("/en/confidentialite");
  });

  it("envoie la question puis affiche la réponse au fil de l'eau, sources et avis compris", async () => {
    let pump!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (pump = c) });
    mockFetch((call) => (call.url === ENDPOINT ? streamResponse(body) : new Response(null, { status: 204 })));
    await mount({ lang: "fr" });
    await ask("Quoi de neuf ?");

    const post = calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe(ENDPOINT);
    expect(post.headers.get("Accept")).toBe("text/event-stream");
    expect(post.body).toEqual({ message: "Quoi de neuf ?", lang: "fr", path: "/studio" });
    expect(q('[role="log"]')!.textContent).toContain("Quoi de neuf ?");

    await act(async () => pump.enqueue(enc.encode(sse([{ type: "meta", conversationId: "c1", messageId: "m9" }, { type: "text", delta: "Voici " }]))));
    await flush();
    expect(q('[role="log"]')!.textContent).toContain("Voici");
    expect(byText(agentFr.input.stop)).toBeTruthy(); // encore en cours
    expect(q('[aria-live="polite"]')!.textContent).toBe(agentFr.status.writing); // pas de morceaux annoncés

    await act(async () =>
      pump.enqueue(
        enc.encode(
          sse([
            { type: "text", delta: "la **réponse** : [le jeu](/jeux/ascendrya), [la page](https://ascendrya.com/p), [piège](https://evil.example/x)." },
            { type: "sources", sources: [{ kind: "release", title: "Ascendrya 1.2", url: "https://ascendrya.com/p", ref: "v1.2", updatedAt: "2026-12-01T00:00:00Z" }, { kind: "faq", title: "Sans lien", url: null }] },
            { type: "done", outcome: "answer" },
          ]),
        ),
      ),
    );
    // Pas de pump.close() : `done` suffit, le flux est annulé par le client.
    await flush();

    const log = q('[role="log"]')!;
    expect(log.textContent).toContain("Voici la réponse");
    expect(byText(agentFr.input.stop)).toBeUndefined();
    // Lien interne : relatif ; lien d'une source : externe sécurisé ; lien hors politique : texte sans href.
    const internal = log.querySelector<HTMLAnchorElement>('a[href="/jeux/ascendrya"]');
    expect(internal).toBeTruthy();
    const external = log.querySelector<HTMLAnchorElement>('.agent-prose a[href="https://ascendrya.com/p"]');
    expect(external?.getAttribute("target")).toBe("_blank");
    expect(external?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(Array.from(log.querySelectorAll("a")).some((a) => a.getAttribute("href")?.includes("evil.example"))).toBe(false);
    expect(log.textContent).toContain("piège");
    // Sources : titre cliquable si url, sinon texte ; ref et date.
    const sources = log.querySelector(".agent-sources")!;
    expect(sources.textContent).toContain(agentFr.sources.title);
    expect(sources.querySelector('a[href="https://ascendrya.com/p"]')!.textContent).toBe("Ascendrya 1.2");
    expect(sources.textContent).toContain("v1.2");
    expect(sources.textContent).toContain("Sans lien");
    expect(sources.querySelectorAll("a")).toHaveLength(1);
    // Annonce vocale : la réponse complète, une fois.
    expect(q('[aria-live="polite"]')!.textContent).toContain("Voici la réponse : le jeu");
    // Le log lui-même n'annonce pas chaque morceau.
    expect(q('[role="log"]')!.getAttribute("aria-live")).toBe("off");
  });

  it("le HTML brut d'une réponse est affiché en texte", async () => {
    mockFetch(() => streamResponse(sse([{ type: "text", delta: '<img src=x onerror="alert(1)"> <script>alert(2)</script>' }, { type: "done", outcome: "answer" }])));
    await mount();
    await ask("test");
    expect(q('[role="log"] img')).toBeNull();
    expect(q('[role="log"] script')).toBeNull();
    expect(q('[role="log"]')!.textContent).toContain("<script>");
  });

  it("lien interne localisé sur /en", async () => {
    mockFetch(() => streamResponse(sse([{ type: "text", delta: "[contact](/contact)" }, { type: "done", outcome: "answer" }])));
    await mount({ lang: "en", texts: agentEn });
    await ask("hi", agentEn.input.send);
    expect(q('[role="log"] a[href="/en/contact"]')).toBeTruthy();
  });

  it("erreur rate_limited en JSON : texte localisé avec le délai", async () => {
    mockFetch(() => json({ error: { code: "rate_limited", retryAfter: 42 } }, 429));
    await mount();
    await ask("encore");
    const alert = q('[role="alert"]')!;
    expect(alert.textContent).toBe(agentFr.errors.rateLimited(42));
    expect(alert.textContent).toContain("42");
  });

  it.each([
    ["invalid", 400, agentFr.errors.invalid],
    ["unauthorized", 401, agentFr.errors.unauthorized],
    ["quota_daily", 429, agentFr.errors.quotaDaily],
    ["not_configured", 503, agentFr.errors.notConfigured],
    ["model_error", 502, agentFr.errors.modelError],
  ])("erreur JSON %s", async (code, status, expected) => {
    mockFetch(() => json({ error: { code } }, status));
    await mount();
    await ask("x");
    expect(q('[role="alert"]')!.textContent).toBe(expected);
  });

  it("erreur du flux et échec réseau", async () => {
    mockFetch(() => streamResponse(sse([{ type: "error", code: "model_error", message: "boom" }, { type: "done", outcome: "error" }])));
    await mount();
    await ask("x");
    expect(q('[role="alert"]')!.textContent).toBe(agentFr.errors.modelError);
    await act(async () => root!.unmount());
    host!.remove();
    mockFetch(() => Promise.reject(new TypeError("offline")));
    await mount();
    await ask("y");
    expect(q('[role="alert"]')!.textContent).toBe(agentFr.errors.network);
  });

  it("Arrêter : annule la requête et garde le texte déjà reçu", async () => {
    let signal: AbortSignal | undefined;
    let pump!: ReadableStreamDefaultController<Uint8Array>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("/conversation")) return json(EMPTY_HISTORY);
        signal = init?.signal ?? undefined;
        const body = new ReadableStream<Uint8Array>({
          start: (c) => void (pump = c),
          cancel: () => undefined,
        });
        signal?.addEventListener("abort", () => pump.error(new DOMException("annulé", "AbortError")));
        return streamResponse(body);
      }),
    );
    await mount();
    await ask("long");
    await act(async () => pump.enqueue(enc.encode(sse([{ type: "text", delta: "Début de réponse" }]))));
    await flush();
    await click(byText(agentFr.input.stop));
    expect(signal?.aborted).toBe(true);
    expect(q('[role="log"]')!.textContent).toContain("Début de réponse");
    expect(q('[role="log"]')!.textContent).toContain(agentFr.messages.stopped);
    expect(byText(agentFr.input.stop)).toBeUndefined();
    expect(q('[role="alert"]')).toBeNull();
  });

  it("Entrée envoie, Maj + Entrée ne le fait pas ; envoi désactivé si vide", async () => {
    mockFetch(() => streamResponse(sse([{ type: "text", delta: "ok" }, { type: "done", outcome: "answer" }])));
    await mount();
    expect(byText(agentFr.input.send)!.hasAttribute("disabled")).toBe(true);
    await type("une question");
    const key = (init: KeyboardEventInit) => act(async () => void textarea().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })));
    await key({ key: "Enter", shiftKey: true });
    await flush();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    await key({ key: "Enter" });
    await flush();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(textarea().value).toBe("");
  });

  it("compteur à l'approche de la limite, envoi bloqué au-delà", async () => {
    mockFetch(() => json({}));
    await mount();
    await type("a".repeat(100));
    expect(q(".agent-counter")!.textContent).toBe("");
    await type("a".repeat(1700));
    expect(q(".agent-counter")!.textContent).toBe(agentFr.input.counter(1700, 2000));
    await type("a".repeat(2001));
    expect(q(".agent-counter")!.textContent).toBe(agentFr.input.tooLong(2000));
    expect(byText(agentFr.input.send)!.hasAttribute("disabled")).toBe(true);
    expect(textarea().getAttribute("aria-invalid")).toBe("true");
  });

  it("suggestions : 3 au plus, un clic envoie la question", async () => {
    mockFetch(() => streamResponse(sse([{ type: "done", outcome: "answer" }])));
    await mount({ suggestions: ["A ?", "B ?", "C ?", "D ?"] });
    expect(host!.querySelectorAll(".agent-suggestion")).toHaveLength(3);
    await click(byText("B ?"));
    expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({ message: "B ?" });
    expect(host!.querySelector(".agent-suggestion")).toBeNull();
  });

  it("préremplit le champ sans envoyer", async () => {
    mockFetch(() => json({}));
    await mount({ prefill: { text: "Question de la visite", nonce: 1 } });
    expect(textarea().value).toBe("Question de la visite");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("avis Utile / Pas utile : POST, aria-pressed, modifiable", async () => {
    mockFetch((call) => (call.url.endsWith("/feedback") ? new Response(null, { status: 204 }) : streamResponse(sse([{ type: "meta", conversationId: "c1", messageId: "m7" }, { type: "text", delta: "r" }, { type: "done", outcome: "answer" }]))));
    await mount();
    await ask("q");
    await click(byText(agentFr.feedback.useful));
    expect(calls.find((c) => c.url.endsWith("/feedback"))!.body).toEqual({ messageId: "m7", value: 1 });
    expect(byText(agentFr.feedback.useful)!.getAttribute("aria-pressed")).toBe("true");
    await click(byText(agentFr.feedback.notUseful));
    expect(byText(agentFr.feedback.useful)!.getAttribute("aria-pressed")).toBe("false");
    expect(byText(agentFr.feedback.notUseful)!.getAttribute("aria-pressed")).toBe("true");
  });

  it("carte de confirmation : Valider envoie la décision puis affiche le statut", async () => {
    const card = { type: "confirmation" as const, actionId: "act-1", title: "Supprimer ma sauvegarde", lines: ["Sauvegarde 1"], expiresAt: new Date(Date.now() + 600_000).toISOString() };
    mockFetch((call) =>
      call.url.includes("/actions/") ? json({ status: "confirmed", message: "Sauvegarde supprimée." }) : streamResponse(sse([{ type: "meta", conversationId: "c", messageId: "m1" }, { type: "card", card }, { type: "done", outcome: "answer" }])),
    );
    await mount();
    await ask("supprime");
    expect(q(".agent-card")!.textContent).toContain("Supprimer ma sauvegarde");
    expect(q(".agent-card")!.textContent).toContain("Sauvegarde 1");
    await click(byText(agentFr.card.confirm));
    const post = calls.find((c) => c.url === `${ENDPOINT}/actions/act-1`)!;
    expect(post.method).toBe("POST");
    expect(post.body).toEqual({ decision: "confirm" });
    expect(q(".agent-card-status")!.textContent).toContain(agentFr.card.status.confirmed);
    expect(q(".agent-card-status")!.textContent).toContain("Sauvegarde supprimée.");
    expect(byText(agentFr.card.confirm)!.hasAttribute("disabled")).toBe(true);
    expect(byText(agentFr.card.cancel)!.hasAttribute("disabled")).toBe(true);
  });

  it("carte expirée : boutons désactivés ; carte d'un autre type : renderCard ou rien", async () => {
    const expired = { type: "confirmation" as const, actionId: "old", title: "Vieille action", lines: [], expiresAt: "2020-01-01T00:00:00Z" };
    const events: AgentEvent[] = [{ type: "card", card: expired }, { type: "card", card: { type: "chart", label: "Courbe" } }, { type: "done", outcome: "answer" }];
    mockFetch(() => streamResponse(sse(events)));
    await mount();
    await ask("x");
    expect(byText(agentFr.card.confirm)!.hasAttribute("disabled")).toBe(true);
    expect(q(".agent-card-status")!.textContent).toContain(agentFr.card.status.expired);
    expect(host!.textContent).not.toContain("Courbe");
    await act(async () => root!.unmount());
    host!.remove();
    mockFetch(() => streamResponse(sse(events)));
    await mount({ renderCard: (c) => (c.type === "chart" ? <figure id="chart-ok">{String(c.label)}</figure> : null) });
    await ask("x");
    expect(q("#chart-ok")!.textContent).toBe("Courbe");
  });

  describe("action start_tour", () => {
    const events: AgentEvent[] = [{ type: "action", action: { type: "start_tour", tour: "user" } }, { type: "text", delta: "Allons-y" }, { type: "done", outcome: "answer" }];

    it("événement annulé par la visite : pas de note", async () => {
      const seen: CustomEventInit[] = [];
      const onTour = (e: Event) => {
        seen.push({ detail: (e as CustomEvent).detail, cancelable: e.cancelable });
        e.preventDefault();
      };
      window.addEventListener(TOUR_EVENT, onTour);
      mockFetch(() => streamResponse(sse(events)));
      await mount();
      await ask("visite");
      window.removeEventListener(TOUR_EVENT, onTour);
      expect(seen).toEqual([{ detail: { action: "start", tour: "user" }, cancelable: true }]);
      expect(host!.textContent).not.toContain(agentFr.status.tourUnavailable);
    });

    it("événement non annulé : note « visite indisponible »", async () => {
      mockFetch(() => streamResponse(sse(events)));
      await mount();
      await ask("visite");
      expect(host!.textContent).toContain(agentFr.status.tourUnavailable);
    });
  });

  it("suppression : confirmation en ligne (jamais window.confirm), puis DELETE et affichage vidé", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    mockFetch((call) => (call.method === "DELETE" ? new Response(null, { status: 204 }) : streamResponse(sse([{ type: "meta", conversationId: "c42", messageId: "m1" }, { type: "text", delta: "réponse" }, { type: "done", outcome: "answer" }]))));
    await mount();
    expect(byText(agentFr.panel.deleteConversation)).toBeUndefined(); // rien à supprimer
    await ask("q");
    await click(byText(agentFr.panel.deleteConversation));
    expect(q(".agent-confirm")!.textContent).toContain(agentFr.panel.deleteQuestion);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    // « Garder » referme sans rien supprimer.
    await click(byText(agentFr.panel.deleteNo));
    expect(q(".agent-confirm")).toBeNull();
    await click(byText(agentFr.panel.deleteConversation));
    await click(byText(agentFr.panel.deleteYes));
    const del = calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe(`${ENDPOINT}/conversation?id=c42`);
    expect(q('[role="log"]')!.textContent).not.toContain("réponse");
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("échec de suppression : message, la conversation reste", async () => {
    mockFetch((call) => (call.method === "DELETE" ? json({}, 500) : streamResponse(sse([{ type: "meta", conversationId: "c1", messageId: "m1" }, { type: "text", delta: "réponse" }, { type: "done", outcome: "answer" }]))));
    await mount();
    await ask("q");
    await click(byText(agentFr.panel.deleteConversation));
    await click(byText(agentFr.panel.deleteYes));
    expect(host!.textContent).toContain(agentFr.panel.deleteFailed);
    expect(q('[role="log"]')!.textContent).toContain("réponse");
  });

  it("nouvelle conversation : oublie conversationId et vide l'affichage", async () => {
    mockFetch(() => streamResponse(sse([{ type: "meta", conversationId: "c1", messageId: "m1" }, { type: "text", delta: "première" }, { type: "done", outcome: "answer" }])));
    await mount();
    await ask("un");
    await click(byText(agentFr.panel.newConversation));
    expect(q('[role="log"]')!.textContent).not.toContain("première");
    await ask("deux");
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts[0]!.body).not.toHaveProperty("conversationId");
    expect(posts[1]!.body).not.toHaveProperty("conversationId");
  });

  it("la deuxième question reprend la conversation en cours", async () => {
    mockFetch(() => streamResponse(sse([{ type: "meta", conversationId: "c1", messageId: "m1" }, { type: "text", delta: "r" }, { type: "done", outcome: "answer" }])));
    await mount();
    await ask("un");
    await ask("deux");
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts[1]!.body).toMatchObject({ conversationId: "c1" });
  });

  /** `fetch` simulé sans réponse tant que le test ne la fournit pas ; historique vide. */
  function stubWith(handler: (url: string, init: RequestInit) => Promise<Response>) {
    calls = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const url = String(input);
        const method = init.method ?? "GET";
        calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : null, headers: new Headers(init.headers) });
        if (method === "GET" && url === `${ENDPOINT}/conversation`) return json(EMPTY_HISTORY);
        return handler(url, init);
      }),
    );
  }
  /** Promesse qui échoue en `AbortError` quand le signal s'interrompt. */
  const hangUntilAbort = (signal?: AbortSignal | null) =>
    new Promise<Response>((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("annulé", "AbortError"))));
  const openStream = (events: AgentEvent[]) => new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(enc.encode(sse(events))) });

  it("suppression pendant une réponse : le chat est interrompu avant le DELETE, l'envoi est bloqué en attendant", async () => {
    let chatSignal: AbortSignal | null | undefined;
    let abortedAtDelete: boolean | undefined;
    let releaseDelete!: () => void;
    stubWith(async (url, init) => {
      if (init.method === "DELETE") {
        abortedAtDelete = chatSignal?.aborted;
        await new Promise<void>((r) => (releaseDelete = r));
        return new Response(null, { status: 204 });
      }
      chatSignal = init.signal;
      return streamResponse(openStream([{ type: "meta", conversationId: "c7", messageId: "m1" }, { type: "text", delta: "début" }]));
    });
    await mount({ suggestions: ["S ?"] });
    await ask("q");
    await click(byText(agentFr.panel.deleteConversation));
    await click(byText(agentFr.panel.deleteYes));
    expect(abortedAtDelete).toBe(true);
    await type("autre question");
    expect(byText(agentFr.input.send)!.hasAttribute("disabled")).toBe(true);
    await act(async () => void textarea().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    await flush();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    await act(async () => releaseDelete());
    await flush();
    expect(q('[role="log"]')!.textContent).not.toContain("début");
  });

  it("erreur HTTP lue après un arrêt : rien n'est affiché sur le tour interrompu", async () => {
    let closeBody!: () => void;
    stubWith(async () => {
      const body = new ReadableStream<Uint8Array>({
        start: (c) => {
          closeBody = () => {
            c.enqueue(enc.encode(JSON.stringify({ error: { code: "model_error" } })));
            c.close();
          };
        },
      });
      return new Response(body, { status: 500, headers: { "Content-Type": "application/json" } });
    });
    await mount();
    await ask("q");
    await click(byText(agentFr.input.stop));
    await act(async () => closeBody());
    await flush();
    expect(q('[role="alert"]')).toBeNull();
    expect(host!.textContent).toContain(agentFr.messages.stopped);
  });

  it("`done` reçu, flux laissé ouvert : le flux est annulé et la question suivante part", async () => {
    let cancelled = false;
    stubWith(async () => {
      const body = new ReadableStream<Uint8Array>({
        start: (c) => c.enqueue(enc.encode(sse([{ type: "meta", conversationId: "c1", messageId: "m1" }, { type: "text", delta: "r" }, { type: "done", outcome: "answer" }]))),
        cancel: () => void (cancelled = true),
      });
      return streamResponse(body);
    });
    await mount();
    await ask("un");
    expect(cancelled).toBe(true);
    await ask("deux");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(2);
  });

  describe("délai maximal des requêtes courtes", () => {
    afterEach(() => vi.useRealTimers());
    const advance = async () => act(async () => void (await vi.advanceTimersByTimeAsync(15_000)));

    it("historique : history-failed après 15 s", async () => {
      vi.useFakeTimers();
      vi.stubGlobal("fetch", vi.fn((_: RequestInfo | URL, init?: RequestInit) => hangUntilAbort(init?.signal)));
      host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
      await act(async () => root!.render(<AgentChat endpoint={ENDPOINT} lang="fr" texts={agentFr} />));
      expect(host.textContent).toContain(agentFr.status.loading);
      await advance();
      expect(host.textContent).toContain(agentFr.panel.historyFailed);
    });

    const streamAnswer = [{ type: "meta" as const, conversationId: "c1", messageId: "m1" }, { type: "text" as const, delta: "r" }, { type: "done" as const, outcome: "answer" as const }];

    it("avis : retour arrière et message d'erreur après 15 s", async () => {
      stubWith((url, init) => (url.endsWith("/feedback") ? hangUntilAbort(init.signal) : Promise.resolve(streamResponse(sse(streamAnswer)))));
      await mount();
      await ask("q");
      vi.useFakeTimers();
      await act(async () => byText(agentFr.feedback.useful)!.click());
      expect(byText(agentFr.feedback.useful)!.getAttribute("aria-pressed")).toBe("true");
      await advance();
      expect(byText(agentFr.feedback.useful)!.getAttribute("aria-pressed")).toBe("false");
      expect(host!.textContent).toContain(agentFr.feedback.failed);
    });

    it("décision sur une carte : message réseau après 15 s, carte de nouveau active", async () => {
      const card = { type: "confirmation" as const, actionId: "a1", title: "Action", lines: [], expiresAt: new Date(Date.now() + 600_000).toISOString() };
      stubWith((url, init) => (url.includes("/actions/") ? hangUntilAbort(init.signal) : Promise.resolve(streamResponse(sse([{ type: "card", card }, { type: "done", outcome: "answer" }])))));
      await mount();
      await ask("q");
      vi.useFakeTimers();
      await act(async () => byText(agentFr.card.confirm)!.click());
      await advance();
      expect(host!.textContent).toContain(agentFr.errors.network);
      expect(byText(agentFr.card.confirm)!.hasAttribute("disabled")).toBe(false);
    });

    it("suppression : message d'échec après 15 s, la conversation reste", async () => {
      stubWith((url, init) => (init.method === "DELETE" ? hangUntilAbort(init.signal) : Promise.resolve(streamResponse(sse(streamAnswer)))));
      await mount();
      await ask("q");
      await click(byText(agentFr.panel.deleteConversation));
      vi.useFakeTimers();
      await act(async () => byText(agentFr.panel.deleteYes)!.click());
      await advance();
      expect(host!.textContent).toContain(agentFr.panel.deleteFailed);
      expect(q('[role="log"]')!.textContent).toContain("r");
      expect(byText(agentFr.input.send)).toBeTruthy();
    });

    it("le flux de chat n'a pas de délai", async () => {
      let signal: AbortSignal | null | undefined;
      stubWith(async (_url, init) => {
        signal = init.signal;
        return streamResponse(new ReadableStream<Uint8Array>({ start: () => undefined }));
      });
      await mount();
      await ask("long");
      vi.useFakeTimers();
      await advance();
      expect(signal?.aborted).toBe(false);
    });
  });

  it("avis : un échec ancien n'écrase pas un choix plus récent", async () => {
    let failFirst!: () => void;
    let n = 0;
    stubWith((url) => {
      if (!url.endsWith("/feedback")) return Promise.resolve(streamResponse(sse([{ type: "meta", conversationId: "c1", messageId: "m1" }, { type: "text", delta: "r" }, { type: "done", outcome: "answer" }])));
      return ++n === 1 ? new Promise<Response>((_, reject) => (failFirst = () => reject(new TypeError("offline")))) : Promise.resolve(new Response(null, { status: 204 }));
    });
    await mount();
    await ask("q");
    await click(byText(agentFr.feedback.useful));
    await click(byText(agentFr.feedback.notUseful));
    await act(async () => failFirst());
    await flush();
    expect(byText(agentFr.feedback.notUseful)!.getAttribute("aria-pressed")).toBe("true");
    expect(byText(agentFr.feedback.useful)!.getAttribute("aria-pressed")).toBe("false");
    expect(host!.textContent).toContain(agentFr.feedback.failed);
  });
});
