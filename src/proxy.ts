import { NextResponse, type NextRequest } from "next/server";
import { LANG_HEADER, PATH_HEADER, isFrOnlyPath, splitLang } from "@/i18n/config";

/**
 * Construit la Content-Security-Policy d'une requête. Pure, donc testable.
 * - `strict-dynamic` : seuls les scripts portant le nonce (et ceux qu'ils chargent) s'exécutent.
 * - `'unsafe-eval'` : développement seulement (React reconstruit les piles d'erreur serveur avec eval).
 * - `style-src 'unsafe-inline'` : les attributs `style=""` (React, Three.js, graphiques) ne peuvent pas porter de nonce ;
 *   le risque est limité car les scripts restent verrouillés par le nonce.
 */
export function buildCsp(nonce: string, isDev: boolean): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com",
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
  // Langue : `/en/...` est réécrit vers la route sans préfixe (l'URL affichée reste `/en/...`), le français reste à la racine.
  const { lang, path } = splitLang(pathname);
  // Admin, API et médias n'existent qu'en français : `/en/admin` renvoie vers `/admin`.
  if (lang === "en" && isFrOnlyPath(path)) {
    return NextResponse.redirect(new URL(`${path}${search}`, request.url));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development");

  // Next.js lit le nonce dans l'en-tête de requête pour l'appliquer à ses scripts lors du rendu.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce); // toujours écrasé
  requestHeaders.set("Content-Security-Policy", csp);
  // Toujours écrasés : un client ne choisit pas la langue par en-tête.
  requestHeaders.set(LANG_HEADER, lang);
  requestHeaders.set(PATH_HEADER, path);

  const response =
    lang === "en"
      ? NextResponse.rewrite(new URL(`${path}${search}`, request.url), { request: { headers: requestHeaders } })
      : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("x-nonce", nonce);
  return response;
}

export const config = {
  matcher: [
    {
      // Hors CSP : API machine-à-machine (api/v1, webhooks, crash, discord), assets Next et fichiers statiques.
      // Ces routes gardent les en-têtes de next.config.ts.
      source:
        "/((?!api/v1|api/webhooks|api/crash|api/discord|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff2?|txt|xml|json|map)$).*)",
      // Pas de condition `missing` sur les préchargements : le proxy doit aussi tourner dessus, sinon x-lang / x-path / x-nonce
      // envoyés par le client ne seraient pas écrasés et la réponse n'aurait pas de CSP.
    },
    // `/en` : redondant avec la règle ci-dessus, mais explicite (les requêtes /en/... doivent toujours être réécrites).
    { source: "/en" },
    { source: "/en/:path*" },
  ],
};
