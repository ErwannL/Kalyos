import { NextResponse, type NextRequest } from "next/server";
import { LANG_HEADER, PATH_HEADER, isFrOnlyPath, splitLang } from "@/i18n/config";
import { HOSTED_PAGE_CSP, isHostedPath } from "@/lib/hosted-page";

/**
 * Origine (scheme + host + port éventuel) de `BLOB_PUBLIC_BASE_URL`, pour `img-src`. Chemin, requête et identifiants sont écartés.
 * Une valeur invalide (non https, illisible, avec identifiants) renvoie `null` et un avertissement.
 */
export function blobPublicOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !u.hostname || u.username || u.password || !/^[a-z0-9.-]+$/i.test(u.hostname)) throw new Error("invalide");
    return u.origin;
  } catch {
    console.warn("[csp] BLOB_PUBLIC_BASE_URL invalide : ignorée pour img-src (attendu : https://hôte).");
    return null;
  }
}

/**
 * Next.js 16 rappelle le proxy sur la route réécrite (`/en/studio` → `/studio`) : ce second passage, sans préfixe, remettait
 * `x-lang` à « fr » et `/en` s'affichait en français. Le premier passage marque donc la requête avec ce jeton, propre au
 * processus et jamais renvoyé au client ; un passage qui le trouve garde la langue et le chemin déjà posés. Un client ne peut
 * pas le deviner : un `x-lang` envoyé par le navigateur reste toujours écrasé.
 */
const REWRITE_PROOF_HEADER = "x-kalyos-lang-proof";
const globalProof = globalThis as typeof globalThis & { __kalyosLangProof?: string };
const REWRITE_PROOF = (globalProof.__kalyosLangProof ??= crypto.randomUUID());

// Calculée une fois : l'avertissement n'est émis qu'au démarrage, pas à chaque requête.
const BLOB_ORIGIN = blobPublicOrigin(process.env.BLOB_PUBLIC_BASE_URL);

/**
 * Construit la Content-Security-Policy d'une requête. Pure, donc testable.
 * - `strict-dynamic` : seuls les scripts portant le nonce (et ceux qu'ils chargent) s'exécutent.
 * - `'unsafe-eval'` : développement seulement (React reconstruit les piles d'erreur serveur avec eval).
 * - `style-src 'unsafe-inline'` : les attributs `style=""` (React, Three.js, graphiques) ne peuvent pas porter de nonce ;
 *   le risque est limité car les scripts restent verrouillés par le nonce.
 */
export function buildCsp(nonce: string, isDev: boolean, blobOrigin: string | null = BLOB_ORIGIN): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://*.public.blob.vercel-storage.com${blobOrigin ? ` ${blobOrigin}` : ""}`,
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Second passage de Next.js après notre propre réécriture : la langue et le chemin du premier passage font foi.
  const rewritten = request.headers.get(REWRITE_PROOF_HEADER) === REWRITE_PROOF;
  const prevLang = request.headers.get(LANG_HEADER);
  // Langue : `/en/...` est réécrit vers la route sans préfixe (l'URL affichée reste `/en/...`), le français reste à la racine.
  const { lang, path } =
    rewritten && prevLang === "en"
      ? { lang: "en" as const, path: request.headers.get(PATH_HEADER) ?? pathname }
      : splitLang(pathname);
  // Admin, API et médias n'existent qu'en français : `/en/admin` renvoie vers `/admin`.
  if (lang === "en" && isFrOnlyPath(path)) {
    return NextResponse.redirect(new URL(`${path}${search}`, request.url));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = isHostedPath(path) ? HOSTED_PAGE_CSP : buildCsp(nonce, process.env.NODE_ENV === "development");

  // Next.js lit le nonce dans l'en-tête de requête pour l'appliquer à ses scripts lors du rendu.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce); // toujours écrasé
  requestHeaders.set("Content-Security-Policy", csp);
  // Toujours écrasés : un client ne choisit pas la langue par en-tête.
  requestHeaders.set(LANG_HEADER, lang);
  requestHeaders.set(PATH_HEADER, path);
  if (lang === "en") requestHeaders.set(REWRITE_PROOF_HEADER, REWRITE_PROOF);
  else requestHeaders.delete(REWRITE_PROOF_HEADER);

  const response =
    lang === "en" && !rewritten
      ? NextResponse.rewrite(new URL(`${path}${search}`, request.url), { request: { headers: requestHeaders } })
      : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("x-nonce", nonce);
  return response;
}

export const config = {
  matcher: [
    {
      // Hors CSP : API machine-à-machine (api/v1, api/internal, webhooks, crash, discord), assets Next et fichiers statiques.
      // Ces routes gardent les en-têtes de next.config.ts.
      source:
        "/((?!api/v1|api/internal|api/webhooks|api/crash|api/discord|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|mp4|woff2?|txt|xml|json|map)$).*)",
      // Pas de condition `missing` sur les préchargements : le proxy doit aussi tourner dessus, sinon x-lang / x-path / x-nonce
      // envoyés par le client ne seraient pas écrasés et la réponse n'aurait pas de CSP.
    },
    // `/en` : redondant avec la règle ci-dessus, mais explicite (les requêtes /en/... doivent toujours être réécrites).
    { source: "/en" },
    { source: "/en/:path*" },
  ],
};
