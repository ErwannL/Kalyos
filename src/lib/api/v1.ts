import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { verifyApiToken, type VerifiedToken } from "@/lib/players/tokens";

export type ApiErrorCode =
  | "invalid_request"
  | "invalid_game"
  | "invalid_credentials"
  | "unauthorized"
  | "forbidden_game"
  | "rate_limited"
  | "internal_error";

/** Erreur API : convertie en réponse JSON uniforme `{error:{code, message}}` par `withApi`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export function errorResponse(e: ApiError): NextResponse {
  return NextResponse.json(
    { error: { code: e.code, message: e.message } },
    { status: e.status, headers: { "Cache-Control": "no-store", ...e.headers } },
  );
}

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Enveloppe d'un handler : toute ApiError (ou erreur inattendue) devient une réponse JSON uniforme. */
export function withApi<A extends unknown[]>(handler: (req: Request, ...args: A) => Promise<Response>) {
  return async (req: Request, ...args: A): Promise<Response> => {
    try {
      return await handler(req, ...args);
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e);
      console.error("[api/v1]", e);
      return errorResponse(new ApiError(500, "internal_error", "Erreur interne."));
    }
  };
}

export function unauthorized(message = "Jeton manquant, invalide, expiré ou révoqué.") {
  return new ApiError(401, "unauthorized", message, { "WWW-Authenticate": 'Bearer realm="kalyos"' });
}

export function extractBearer(req: Request): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "");
  return m?.[1] ?? null;
}

/**
 * Exige un jeton Bearer valide (non expiré, non révoqué, joueur existant). Lève ApiError sinon.
 * `game` (slug) : si fourni, le jeton doit avoir été émis pour ce jeu (sinon 403 `forbidden_game`).
 * À utiliser dans chaque route protégée : `withApi(async (req) => { const auth = await requirePlayerToken(req); … })`.
 */
export async function requirePlayerToken(req: Request, game?: string): Promise<VerifiedToken> {
  const raw = extractBearer(req);
  if (!raw) throw unauthorized();
  const verified = await verifyApiToken(getDb(), raw);
  if (!verified) throw unauthorized();
  if (game !== undefined && verified.game.slug !== game) {
    throw new ApiError(403, "forbidden_game", "Ce jeton n'est pas valable pour ce jeu.");
  }
  return verified;
}
