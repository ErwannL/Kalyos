import { describe, expect, it } from "vitest";
import type { AgentEvent } from "@/lib/agents/core/protocol";
import { readSse } from "./sse";

/** Flux d'octets à partir de morceaux de texte (ou d'octets bruts). */
function streamOf(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(typeof c === "string" ? enc.encode(c) : c);
      controller.close();
    },
  });
}

async function collect(chunks: (string | Uint8Array)[]): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const e of readSse(streamOf(chunks))) out.push(e);
  return out;
}

const ev = (e: AgentEvent) => `data: ${JSON.stringify(e)}\n\n`;

describe("readSse", () => {
  it("lit plusieurs événements dans un seul morceau", async () => {
    const out = await collect([ev({ type: "text", delta: "a" }) + ev({ type: "text", delta: "b" }) + ev({ type: "done", outcome: "answer" })]);
    expect(out).toEqual([
      { type: "text", delta: "a" },
      { type: "text", delta: "b" },
      { type: "done", outcome: "answer" },
    ]);
  });

  it("reconstitue un événement coupé à n'importe quelle frontière", async () => {
    const full = ev({ type: "text", delta: "bonjour" }) + ev({ type: "done", outcome: "answer" });
    for (let cut = 1; cut < full.length; cut++) {
      const out = await collect([full.slice(0, cut), full.slice(cut)]);
      expect(out, `coupure à ${cut}`).toEqual([
        { type: "text", delta: "bonjour" },
        { type: "done", outcome: "answer" },
      ]);
    }
  });

  it("gère un caractère multi-octets coupé entre deux morceaux", async () => {
    const bytes = new TextEncoder().encode(ev({ type: "text", delta: "é€" }));
    const out = await collect([bytes.slice(0, 20), bytes.slice(20)]);
    expect(out).toEqual([{ type: "text", delta: "é€" }]);
  });

  it("joint les lignes data: multiples par un saut de ligne", async () => {
    const out = await collect(['data: {"type":"text",\ndata: "delta":"x"}\n\n']);
    expect(out).toEqual([{ type: "text", delta: "x" }]);
  });

  it("accepte les fins de ligne CRLF, les commentaires et les autres champs", async () => {
    const out = await collect([': ping\r\n\r\nevent: message\r\nid: 3\r\ndata: {"type":"done","outcome":"answer"}\r\n\r\n']);
    expect(out).toEqual([{ type: "done", outcome: "answer" }]);
  });

  it("ignore un JSON invalide et un type inconnu, et continue", async () => {
    const out = await collect(["data: {pas du json\n\n", 'data: {"type":"inconnu"}\n\n', "data: 42\n\n", "data: null\n\n", ev({ type: "text", delta: "ok" })]);
    expect(out).toEqual([{ type: "text", delta: "ok" }]);
  });

  it("lit un dernier événement sans ligne vide finale", async () => {
    const out = await collect(['data: {"type":"done","outcome":"answer"}']);
    expect(out).toEqual([{ type: "done", outcome: "answer" }]);
  });

  it("flux vide : aucun événement", async () => {
    expect(await collect([])).toEqual([]);
  });

  it("fin de ligne CRLF coupée entre deux morceaux : pas de fausse ligne vide", async () => {
    const out = await collect(['data: {"type":"text",\r', '\ndata: "delta":"a"}\r\n\r\n']);
    expect(out).toEqual([{ type: "text", delta: "a" }]);
  });

  it("\r final en fin de flux : le dernier bloc est lu", async () => {
    const out = await collect(['data: {"type":"done","outcome":"answer"}\r']);
    expect(out).toEqual([{ type: "done", outcome: "answer" }]);
  });
});
