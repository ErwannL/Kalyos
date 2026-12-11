import { createHash, timingSafeEqual } from "node:crypto";
import { getDb, type Db } from "@/db/client";
import { ApiError, readBodyBytes } from "@/lib/api/v1";

/**
 * API interne du compte unique (`/api/internal/identity/*`), appelée de serveur à serveur par les jeux du studio.
 * Bloquée côté Internet par Caddy ET protégée par `Authorization: Bearer <IDENTITY_API_SECRET>`. Pas de contrôle d'Origin.
 */

export const MIN_SECRET_LENGTH = 32;

/** Réponse d'un handler : statut, corps JSON éventuel (absent pour 204), en-têtes. */
export interface IdentityResult {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

const digest = (v: string) => createHash("sha256").update(v).digest();

/** 200 si le secret est bon (comparaison à temps constant), 401 sinon, 503 si le secret n'est pas configuré (ou trop court). */
export function checkIdentityAuth(authorization: string | null, secret = process.env.IDENTITY_API_SECRET): 200 | 401 | 503 {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return 503;
  const m = /^Bearer (.+)$/.exec(authorization ?? "");
  // Empreintes de même longueur : timingSafeEqual ne fuit ni le contenu ni la longueur du secret.
  if (!m || !timingSafeEqual(digest(m[1]!), digest(secret))) return 401;
  return 200;
}

const reply = (r: IdentityResult) =>
  r.body === undefined
    ? new Response(null, { status: r.status, headers: { "Cache-Control": "no-store", ...r.headers } })
    : Response.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store", ...r.headers } });

/** Enveloppe d'une route interne : secret, corps JSON borné, erreurs JSON `{error}` (jamais de détail interne). */
export function identityRoute(handler: (db: Db, body: unknown) => Promise<IdentityResult>, maxBytes = 8 * 1024) {
  return async (req: Request): Promise<Response> => {
    const auth = checkIdentityAuth(req.headers.get("authorization"));
    if (auth === 503) {
      console.warn(`[identity] IDENTITY_API_SECRET absent ou trop court (${MIN_SECRET_LENGTH} caractères minimum).`);
      return reply({ status: 503, body: { error: "not_configured" } });
    }
    if (auth === 401) return reply({ status: 401, body: { error: "unauthorized" } });
    let body: unknown;
    try {
      const bytes = await readBodyBytes(req, maxBytes);
      body = JSON.parse(bytes.toString("utf8"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 413) return reply({ status: 413, body: { error: "payload_too_large" } });
      return reply({ status: 400, body: { error: "invalid", message: "Corps JSON invalide." } });
    }
    try {
      return reply(await handler(getDb(), body));
    } catch (e) {
      // Jamais l'erreur entière : une erreur SQL embarque ses paramètres (hash, e-mail).
      console.error("[identity] erreur interne", e instanceof Error ? e.name : "inconnue");
      return reply({ status: 500, body: { error: "internal_error" } });
    }
  };
}
