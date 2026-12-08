/** Contrôle CSRF des route handlers POST : l'en-tête Origin doit correspondre à l'hôte de la requête. */
export function isSameOrigin(origin: string | null, host: string | null, forwardedHost?: string | null): boolean {
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  return [host, forwardedHost].some((h) => !!h && h.split(",")[0]?.trim() === originHost);
}

export type TrustProxyHeader = "x-real-ip" | "x-forwarded-for";

export function trustProxyHeader(value = process.env.TRUST_PROXY_HEADER): TrustProxyHeader | null {
  const v = value?.trim().toLowerCase();
  return v === "x-real-ip" || v === "x-forwarded-for" ? v : null;
}

let warned = false;

/**
 * IP du client, uniquement via l'en-tête qu'un proxy de confiance garantit (TRUST_PROXY_HEADER).
 * Sans configuration : null (pas de limite par IP, la limite par e-mail reste active).
 * Pour x-forwarded-for : entrée la plus à droite, ajoutée par le proxy de confiance.
 */
export function clientIp(
  get: (name: string) => string | null,
  header: TrustProxyHeader | null = trustProxyHeader(),
): string | null {
  if (!header) {
    if (!warned && process.env.NODE_ENV === "production") {
      warned = true;
      console.warn("TRUST_PROXY_HEADER non défini : pas de limitation de connexion par IP.");
    }
    return null;
  }
  const raw = get(header);
  if (!raw) return null;
  const value = header === "x-forwarded-for" ? raw.split(",").at(-1) : raw;
  return value?.trim() || null;
}
