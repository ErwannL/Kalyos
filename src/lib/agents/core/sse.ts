import type { AgentEvent } from "./protocol";

const encoder = new TextEncoder();

/** Un événement du flux `text/event-stream` : `data: <json>` suivi d'une ligne vide. */
export function encodeEvent(e: AgentEvent): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(e)}\n\n`);
}

export const SSE_HEADERS: Record<string, string> = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
  "X-Accel-Buffering": "no",
};
