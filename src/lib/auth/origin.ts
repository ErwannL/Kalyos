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

export function clientIp(forwardedFor: string | null, realIp: string | null): string {
  return forwardedFor?.split(",")[0]?.trim() || realIp?.trim() || "unknown";
}
