import { getDb, type Db } from "@/db/client";
import type { Game } from "@/db/schema";
import { ApiError, json, readBodyBytes } from "@/lib/api/v1";
import { clientIp } from "@/lib/auth/origin";
import { hitRateLimit } from "@/lib/platform/rate-limit";
import { MAX_COMPRESSED_BYTES } from "./cr1";
import { findGameByIngestKey } from "./keys";
import { InvalidCrashReport, ingestUnrealCrash } from "./ingest";
import { getCrashStorage } from "./storage";

export const CRASH_IP_LIMIT = { max: 30, windowMs: 60 * 1000 };
export const CRASH_GAME_LIMIT = { max: 300, windowMs: 60 * 1000 };

/**
 * Clé d'ingestion : segment de chemin, sinon `?key=`, sinon en-tête `X-Kalyos-Key`.
 * Le Crash Reporter d'Unreal ajoute lui-même `?AppID=…` à DataRouterUrl : si l'URL configurée contenait déjà un `?key=…`,
 * la valeur reçue serait « clé?AppID=… ». On coupe donc au premier `?`.
 */
export function extractIngestKey(req: Request, pathKey?: string | null): string | null {
  const raw = pathKey ?? new URL(req.url).searchParams.get("key") ?? req.headers.get("x-kalyos-key");
  const key = raw?.split("?")[0]?.trim();
  return key ? key : null;
}

/** Limite par IP de confiance (TRUST_PROXY_HEADER) ; sans IP de confiance, seule la limite par jeu s'applique. */
export async function limitByIp(db: Db, req: Request, scope: string, limit: { max: number; windowMs: number }) {
  const ip = clientIp((n) => req.headers.get(n));
  if (!ip) return;
  await enforce(db, `${scope}-ip:${ip}`, limit);
}

export async function enforce(db: Db, key: string, limit: { max: number; windowMs: number }) {
  const wait = await hitRateLimit(db, key, limit.max, limit.windowMs);
  if (wait > 0) throw new ApiError(429, "rate_limited", "Trop de requêtes. Réessayez plus tard.", { "Retry-After": String(wait) });
}

/** Authentifie par clé d'ingestion (401 uniforme si jeu inconnu, sans clé ou clé fausse) et applique les limites. */
export async function authenticateIngest(db: Db, req: Request, scope: string, slug: string, pathKey?: string | null): Promise<Game> {
  // La limite par IP précède l'authentification : elle borne aussi les essais de clé.
  await limitByIp(db, req, scope, CRASH_IP_LIMIT);
  const game = await findGameByIngestKey(db, slug, extractIngestKey(req, pathKey));
  if (!game) throw new ApiError(401, "unauthorized", "Clé d'ingestion manquante ou invalide.");
  return game;
}

export async function handleUnrealCrash(req: Request, slug: string, pathKey?: string | null): Promise<Response> {
  const db = getDb();
  const game = await authenticateIngest(db, req, "crash", slug, pathKey);
  await enforce(db, `crash-game:${game.id}`, CRASH_GAME_LIMIT);
  const archive = await readBodyBytes(req, MAX_COMPRESSED_BYTES);
  try {
    const result = await ingestUnrealCrash(
      { db, storage: getCrashStorage() },
      { game, archive, appVersion: new URL(req.url).searchParams.get("AppVersion") },
    );
    return json({ id: result.id, duplicate: result.duplicate });
  } catch (e) {
    if (e instanceof InvalidCrashReport) throw new ApiError(400, "invalid_request", e.message);
    throw e;
  }
}
