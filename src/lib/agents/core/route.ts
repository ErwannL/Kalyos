import "server-only";
import { getDb } from "@/db/client";
import { ApiError, readBodyBytes } from "@/lib/api/v1";
import { clientIp, isSameOrigin } from "@/lib/auth/origin";
import { isLang, type Lang } from "@/i18n/config";
import { getModelDriver } from "./drivers";
import { ModelError } from "./errors";
import { resolvePrincipal } from "./principal";
import {
  chat,
  decideAction,
  deleteConversation,
  feedback,
  getConversation,
  newConversation,
  type ServiceDeps,
  type ServiceError,
} from "./service";
import { SSE_HEADERS } from "./sse";
import type { AgentDefinition } from "./types";

/** Taille maximale d'un corps JSON : un message fait 2 000 caractères au plus. */
export const MAX_BODY_BYTES = 16 * 1024;

type Result = ServiceError | { kind: "json"; status: number; body: unknown } | { kind: "empty"; status: 204 } | { kind: "stream"; stream: ReadableStream<Uint8Array> };

function toResponse(r: Result): Response {
  switch (r.kind) {
    case "stream":
      return new Response(r.stream, { status: 200, headers: SSE_HEADERS });
    case "empty":
      return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    case "json":
      return Response.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
    case "error":
      return Response.json(r.body, {
        status: r.status,
        headers: { "Cache-Control": "no-store", ...(r.body.error.retryAfter ? { "Retry-After": String(r.body.error.retryAfter) } : {}) },
      });
  }
}

/** Corps JSON limité à 16 Ko ; `undefined` si absent, trop gros ou illisible (le service répond alors 400). */
async function readJson(request: Request): Promise<unknown> {
  try {
    const bytes = await readBodyBytes(request, MAX_BODY_BYTES);
    return bytes.length === 0 ? undefined : JSON.parse(bytes.toString("utf8"));
  } catch (e) {
    if (e instanceof ApiError || e instanceof SyntaxError) return undefined;
    throw e;
  }
}

/** Route handlers d'un agent (docs/agents.md, section 5) : enveloppes fines autour de `service.ts`. */
export function createAgentHandlers(agent: AgentDefinition) {
  async function deps(request: Request, opts: { createVisitor: boolean }): Promise<ServiceDeps> {
    const h = request.headers;
    const sameOrigin = isSameOrigin(h.get("origin"), h.get("host"), h.get("x-forwarded-host"));
    // Pas de cookie anonyme posé pour une requête d'une autre origine.
    const principal = sameOrigin || !opts.createVisitor ? await resolvePrincipal(agent.audience, { createVisitor: opts.createVisitor && sameOrigin }) : null;
    return {
      db: getDb(),
      principal,
      ip: clientIp((n) => h.get(n)),
      sameOrigin,
      driver: (ctx) => {
        try {
          return getModelDriver(agent, ctx);
        } catch (e) {
          if (e instanceof ModelError && e.code === "not_configured") return null;
          throw e;
        }
      },
    };
  }

  return {
    chat: {
      POST: async (request: Request): Promise<Response> => {
        const body = await readJson(request);
        return toResponse(await chat(await deps(request, { createVisitor: true }), agent, body));
      },
    },
    conversation: {
      GET: async (request: Request): Promise<Response> =>
        toResponse(await getConversation(await deps(request, { createVisitor: false }), agent)),
      POST: async (request: Request): Promise<Response> => {
        const body = (await readJson(request)) as { lang?: unknown } | undefined;
        const lang: Lang = isLang(body?.lang) ? body.lang : "fr";
        return toResponse(await newConversation(await deps(request, { createVisitor: true }), agent, lang));
      },
      DELETE: async (request: Request): Promise<Response> => {
        const url = new URL(request.url);
        return toResponse(
          await deleteConversation(await deps(request, { createVisitor: false }), agent, {
            id: url.searchParams.get("id"),
            all: url.searchParams.get("all") === "1",
          }),
        );
      },
    },
    feedback: {
      POST: async (request: Request): Promise<Response> => {
        const body = await readJson(request);
        return toResponse(await feedback(await deps(request, { createVisitor: false }), agent, body));
      },
    },
    action: {
      POST: async (request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> => {
        const [{ id }, body] = await Promise.all([context.params, readJson(request)]);
        return toResponse(await decideAction(await deps(request, { createVisitor: false }), agent, id, body));
      },
    },
  };
}
