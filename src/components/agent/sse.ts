/**
 * Lecteur de flux `text/event-stream` (docs/agents.md section 7) : un objet JSON par événement `data:`.
 * Tolère les événements coupés entre deux morceaux, plusieurs événements par morceau, les lignes `data:` multiples
 * (jointes par un saut de ligne) et les fins de ligne `\r\n`. JSON invalide ou type inconnu : l'événement est ignoré.
 */
import type { AgentEvent } from "@/lib/agents/core/protocol";

const KNOWN_TYPES = new Set(["meta", "text", "tool", "sources", "card", "action", "error", "done"]);

/** Décode le contenu d'un bloc d'événement (lignes séparées par `\n`) ; `null` si rien d'exploitable. */
export function parseSseBlock(block: string): AgentEvent | null {
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (!line.startsWith("data:")) continue; // commentaires (`:`), `event:`, `id:`, `retry:` : sans objet ici
    data.push(line.slice(5).replace(/^ /, ""));
  }
  if (data.length === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.join("\n"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const type = (parsed as { type?: unknown }).type;
  if (typeof type !== "string" || !KNOWN_TYPES.has(type)) return null;
  return parsed as AgentEvent;
}

export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<AgentEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // `\r` final d'un morceau, gardé en attente : le morceau suivant peut commencer par `\n` (fin de ligne CRLF coupée).
  let pendingCr = false;
  let completed = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      let text: string = (pendingCr ? "\r" : "") + decoder.decode(value, { stream: !done });
      pendingCr = !done && text.endsWith("\r");
      if (pendingCr) text = text.slice(0, -1);
      buffer += text.replace(/\r\n?/g, "\n");
      let end: number;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const event = parseSseBlock(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (event) yield event;
      }
      if (done) break;
    }
    // Flux fermé sans ligne vide finale : le dernier bloc compte quand même.
    const rest = parseSseBlock(buffer);
    completed = true;
    if (rest) yield rest;
  } finally {
    // Sortie anticipée du consommateur (événement final reçu, flux resté ouvert) : le flux est annulé.
    if (!completed) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
